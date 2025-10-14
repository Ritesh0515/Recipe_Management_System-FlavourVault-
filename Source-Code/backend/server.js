// 1. Import required packages
const express = require('express');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

// 2. Create Express app
const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// 3. Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// 4. Serve static frontend
app.use(express.static(path.join(__dirname, '../frontend')));

// 5. Database connection
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: 'MYSQL@0515#_ritesh',
  database: 'flavorvault'
});
db.connect(err => {
  if (err) {
    console.error('Database connection failed:', err);
  } else {
    console.log('Connected to MySQL database');
    // Ensure users table exists
    const createUsers = `
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `;
    db.query(createUsers, ce => {
      if (ce) console.error('Failed to ensure users table:', ce);
      else console.log('Users table ready');
    });

    // Ensure recipes table has `diet` column
    const addDietColumn = `
  ALTER TABLE recipes
  ADD COLUMN diet VARCHAR(50) DEFAULT 'veg';
`;
    db.query(addDietColumn, ce => {
      if (ce && ce.code !== 'ER_DUP_FIELDNAME') {
        console.error('Failed to add diet column:', ce);
      } else {
        console.log('Diet column ensured in recipes table');
      }
    });
  }
});

// 6.a Health check (API + DB)
app.get('/api/health', (req, res) => {
  db.query('SELECT 1 AS ok', err => {
    if (err) {
      return res.status(500).json({ ok: false, error: 'DB not reachable', details: err.code || String(err) });
    }
    res.json({ ok: true });
  });
});

// 6. Authentication middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(401);
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
}

// 7. Test route
app.get('/api/test', (req, res) => {
  res.json({ message: 'FlavorVault Backend is running!' });
});

// 8. User Registration
app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;
  db.query('SELECT id FROM users WHERE email = ?', [email], async (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err.code || String(err) });
    if (results.length) return res.status(400).json({ error: 'User already exists' });
    const hashedPassword = await bcrypt.hash(password, 10);
    db.query(
      'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
      [username, email, hashedPassword],
      (err, result) => {
        if (err) return res.status(500).json({ error: 'Failed to create user', details: err.code || String(err) });
        const user = { id: result.insertId, username, email };
        const token = jwt.sign({ userId: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
        res.json({ message: 'User registered successfully', token, user });
      }
    );
  });
});

// 9. User Login
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.query('SELECT id, username, email, password_hash FROM users WHERE email = ?', [email], async (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err.code || String(err) });
    if (!results.length) return res.status(400).json({ error: 'User not found' });
    const user = results[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(400).json({ error: 'Invalid password' });
    const token = jwt.sign({ userId: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ message: 'Login successful', token, user: { id: user.id, username: user.username, email: user.email } });
  });
});

// 10. Recipe CRUD (with auth where required)
// Create
app.post('/api/recipes', authenticateToken, (req, res) => {
  const { title, description, ingredients, instructions, category, diet, prep_time, cook_time, servings, image_url, video_url } = req.body;
  const userId = req.user.userId;
 // ADD THIS DEBUG:
  console.log('=== CREATING RECIPE ===');
  console.log('Title:', title);
  console.log('Diet received:', diet);
  console.log('Category:', category);
  console.log('Full req.body:', req.body);

  db.query(
    `INSERT INTO recipes 
      (user_id, title, description, ingredients, instructions, category, diet, prep_time, cook_time, servings, image_url, video_url) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, title, description, ingredients, instructions, category, diet, prep_time, cook_time, servings, image_url, video_url],
    (err, result) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json({ message: 'Recipe created', recipeId: result.insertId });
    }
  );
});

// Read all
app.get('/api/recipes', (req, res) => {
  db.query(
    `SELECT r.*, u.username, r.diet 
     FROM recipes r
     JOIN users u ON r.user_id = u.id
     ORDER BY r.created_at DESC`,
    (err, results) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(results);
    }
  );
});

// Read one
app.get('/api/recipes/:id', (req, res) => {
  const id = req.params.id;
  db.query(
    `SELECT r.*, u.username, r.diet 
     FROM recipes r
     JOIN users u ON r.user_id = u.id
     WHERE r.id = ?`,
    [id],
    (err, results) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (!results.length) return res.status(404).json({ error: 'Recipe not found' });
      res.json(results[0]);
    }
  );
});

// Update
app.put('/api/recipes/:id', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const { title, description, ingredients, instructions, category, diet, prep_time, cook_time, servings, image_url, video_url } = req.body;
  const { id } = req.params;
  db.query('SELECT user_id FROM recipes WHERE id = ?', [id], (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!results.length) return res.status(404).json({ error: 'Recipe not found' });
    if (results[0].user_id !== userId) return res.status(403).json({ error: 'Not authorized' });
    db.query(
      `UPDATE recipes SET 
         title=?, description=?, ingredients=?, instructions=?, category=?, diet=?, prep_time=?, cook_time=?, servings=?, image_url=?, video_url=?
       WHERE id=?`,
      [title, description, ingredients, instructions, category, diet, prep_time, cook_time, servings, image_url, video_url, id],
      err => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json({ message: 'Recipe updated' });
      }
    );
  });
});

// Delete
app.delete('/api/recipes/:id', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const { id } = req.params;
  db.query('SELECT user_id FROM recipes WHERE id = ?', [id], (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!results.length) return res.status(404).json({ error: 'Recipe not found' });
    if (results[0].user_id !== userId) return res.status(403).json({ error: 'Not authorized' });
    db.query('DELETE FROM recipes WHERE id = ?', [id], err => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json({ message: 'Recipe deleted' });
    });
  });
});

// 11. Favorites
app.post('/api/favorites', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const { recipeId } = req.body;
  db.query('INSERT INTO favorites (user_id, recipe_id) VALUES (?, ?)', [userId, recipeId], err => {
    if (err && err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Already favorited' });
    if (err) return res.status(500).json({ error: 'Database error' });
    res.json({ message: 'Recipe added to favorites' });
  });
});
app.get('/api/favorites', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  db.query(
    `SELECT r.*, u.username, r.diet 
     FROM recipes r 
     JOIN favorites f ON r.id = f.recipe_id 
     JOIN users u ON r.user_id = u.id 
     WHERE f.user_id = ?`,
    [userId],
    (err, results) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(results);
    }
  );
});
app.delete('/api/favorites/:recipeId', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const recipeId = req.params.recipeId;
  db.query('DELETE FROM favorites WHERE user_id = ? AND recipe_id = ?', [userId, recipeId], err => {
    if (err) return res.status(500).json({ error: 'Database error' });
    res.json({ message: 'Recipe removed from favorites' });
  });
});

// 12. Comments
app.post('/api/comments', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const { recipeId, content } = req.body;
  db.query('INSERT INTO comments (user_id, recipe_id, content) VALUES (?, ?, ?)', [userId, recipeId, content], (err, result) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    res.json({ message: 'Comment added', commentId: result.insertId });
  });
});
app.get('/api/comments/:recipeId', (req, res) => {
  db.query(
    `SELECT c.id, c.content, c.created_at, u.username 
       FROM comments c 
       JOIN users u ON c.user_id = u.id 
       WHERE c.recipe_id = ? 
       ORDER BY c.created_at DESC`,
    [req.params.recipeId],
    (err, results) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(results);
    }
  );
});

// 13.a My Recipes (for profile)
app.get('/api/my/recipes', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  db.query(
    `SELECT r.*, u.username, r.diet 
     FROM recipes r 
     JOIN users u ON r.user_id = u.id 
     WHERE r.user_id = ? 
     ORDER BY r.created_at DESC`,
    [userId],
    (err, results) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(results);
    }
  );
});

// 13. Fallback frontend serving for client-side routing (non-API requests)
// Express 5 no longer supports '*' path. Use a regex and exclude '/api'.
// Also, if the path has an extension (e.g., .html, .css, .js, images), let static middleware handle it.
app.get(/^\/(?!api).*/, (req, res, next) => {
  if (path.extname(req.path)) return next();
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// 14. Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
