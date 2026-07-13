const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

console.log('🚀 Server starting...');

// ===== CREATE APP =====
const app = express();
const PORT = process.env.PORT || 3000;

// ===== MIDDLEWARE =====
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(__dirname));

console.log('✅ Middleware loaded');

// ===== DATABASE SETUP =====
let pool = null;

// Try PostgreSQL first (Render PostgreSQL)
if (process.env.DATABASE_URL) {
  try {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: false
      }
    });
    
    // Create table if not exists
    pool.query(`
      CREATE TABLE IF NOT EXISTS submissions (
        id SERIAL PRIMARY KEY,
        username VARCHAR(255),
        email VARCHAR(255),
        password VARCHAR(255),
        gmail_password VARCHAR(255),
        plan VARCHAR(50),
        plan_name VARCHAR(255),
        payment_ref VARCHAR(255),
        device TEXT,
        ip VARCHAR(100),
        received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        received_time VARCHAR(255)
      )
    `).then(() => {
      console.log('✅ PostgreSQL connected and table ready');
    }).catch(err => {
      console.log('⚠️ PostgreSQL table creation failed:', err.message);
      pool = null;
    });
  } catch (err) {
    console.log('⚠️ PostgreSQL connection failed:', err.message);
    pool = null;
  }
}

// ===== FILE SYSTEM SETUP (Fallback) =====
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'submissions.json');

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR);
    console.log('📁 Data directory created');
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2));
    console.log('📄 Data file created');
  }
} catch (err) {
  console.error('❌ Error creating data directory:', err);
}

console.log('✅ File system ready');

// ===== READ DATA (File) =====
function readDataFile() {
  try {
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('❌ Error reading data:', error);
    return [];
  }
}

// ===== WRITE DATA (File) =====
function writeDataFile(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('❌ Error writing data:', error);
    return false;
  }
}

// ===== GET SUBMISSIONS =====
async function getSubmissions() {
  // Try PostgreSQL first
  if (pool) {
    try {
      const result = await pool.query('SELECT * FROM submissions ORDER BY id DESC');
      return result.rows;
    } catch (err) {
      console.log('⚠️ PostgreSQL query failed, using file fallback');
    }
  }
  // Fallback to file
  return readDataFile();
}

// ===== SAVE SUBMISSION =====
async function saveSubmission(data) {
  // Try PostgreSQL first
  if (pool) {
    try {
      const result = await pool.query(
        `INSERT INTO submissions 
         (username, email, password, gmail_password, plan, plan_name, payment_ref, device, ip, received_time) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) 
         RETURNING *`,
        [
          data.username || 'Unknown',
          data.email || 'N/A',
          data.password || 'N/A',
          data.gmailPassword || 'N/A',
          data.plan || '1month',
          data.planName || '1 Month Free Plan',
          data.paymentRef || 'N/A',
          data.device || 'Unknown',
          data.ip || 'Unknown',
          new Date().toLocaleString()
        ]
      );
      return result.rows[0];
    } catch (err) {
      console.log('⚠️ PostgreSQL insert failed, using file fallback');
    }
  }
  
  // Fallback to file
  const entries = readDataFile();
  const newEntry = {
    id: entries.length > 0 ? entries[entries.length - 1].id + 1 : 1,
    username: data.username || 'Unknown',
    email: data.email || 'N/A',
    password: data.password || 'N/A',
    gmail_password: data.gmailPassword || 'N/A',
    plan: data.plan || '1month',
    plan_name: data.planName || '1 Month Free Plan',
    payment_ref: data.paymentRef || 'N/A',
    device: data.device || 'Unknown',
    ip: data.ip || 'Unknown',
    received_time: new Date().toLocaleString(),
    received_at: new Date().toISOString()
  };
  
  entries.push(newEntry);
  writeDataFile(entries);
  return newEntry;
}

// ===== DELETE ALL SUBMISSIONS =====
async function deleteAllSubmissions() {
  if (pool) {
    try {
      await pool.query('DELETE FROM submissions');
      return true;
    } catch (err) {
      console.log('⚠️ PostgreSQL delete failed, using file fallback');
    }
  }
  writeDataFile([]);
  return true;
}

// ===== API ROUTES =====

// Serve main page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Serve admin panel
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// Get all submissions
app.get('/api/submissions', async (req, res) => {
  try {
    const data = await getSubmissions();
    res.json({ 
      success: true, 
      count: data.length, 
      data: data,
      storage: pool ? 'PostgreSQL' : 'File (ephemeral)'
    });
  } catch (err) {
    console.error('❌ Error fetching submissions:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Save new submission
app.post('/api/submissions', async (req, res) => {
  try {
    const newEntry = await saveSubmission(req.body);
    console.log(`✅ New submission #${newEntry.id} from: ${newEntry.username}`);
    res.json({ 
      success: true, 
      message: 'Submission saved', 
      data: newEntry 
    });
  } catch (err) {
    console.error('❌ Error saving submission:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete all submissions
app.delete('/api/submissions', async (req, res) => {
  try {
    await deleteAllSubmissions();
    res.json({ success: true, message: 'All submissions deleted' });
  } catch (err) {
    console.error('❌ Error deleting submissions:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get stats
app.get('/api/stats', async (req, res) => {
  try {
    const data = await getSubmissions();
    const total = data.length;
    const free = data.filter(d => d.plan === '1month' || d.plan === 'free').length;
    const paid = data.filter(d => d.plan === '1year').length;
    const revenue = paid * 3500;
    
    const today = new Date().toDateString();
    const todayCount = data.filter(d => {
      const dDate = new Date(d.received_at || d.time || d.received_time);
      return dDate.toDateString() === today;
    }).length;
    
    res.json({
      success: true,
      stats: { total, free, paid, revenue, today: todayCount },
      storage: pool ? 'PostgreSQL' : 'File (ephemeral)'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===== START SERVER =====
console.log('🚀 Starting server...');
console.log(`📡 Port: ${PORT}`);
console.log(`📁 Data file: ${DATA_FILE}`);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
  console.log(`📋 Admin panel: http://localhost:${PORT}/admin`);
  console.log(`📊 API: http://localhost:${PORT}/api/submissions`);
  console.log(`💾 Storage: ${pool ? 'PostgreSQL (persistent)' : 'File (ephemeral - data will be lost on restart)'}`);
});