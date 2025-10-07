// script.js

// API Base URL
const API_BASE = 'http://localhost:3000/api';

// ---------- Auth Utilities ----------
function isLoggedIn() {
  return localStorage.getItem('token') !== null;
}
function getCurrentUser() {
  const userStr = localStorage.getItem('user');
  return userStr ? JSON.parse(userStr) : null;
}
function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = 'index.html';
}

// Toggle mobile menu visibility
function toggleMenu() {
  const navList = document.querySelector('.nav-list');
  navList.classList.toggle('active');
}

// Update navigation based on login status
function updateNavigation() {
  const navList = document.querySelector('.nav-list');
  const signupBtn = navList.querySelector('.signup-btn');
  
  if (isLoggedIn()) {
    const user = getCurrentUser();
    signupBtn.innerHTML = `
      <a href="add-recipe.html">Add Recipe</a>
      <a href="profile.html">Profile (${user.username})</a>
      <a href="#" onclick="logout()">Logout</a>
    `;
  } else {
    signupBtn.innerHTML = `
      <a href="login.html">Login</a>
      <a href="signup.html">Sign Up</a>
    `;
  }
}

// Load recipes from backend API
async function loadRecipes() {
  try {
    const response = await fetch(`${API_BASE}/recipes`);
    const recipes = await response.json();
    
    const recipeSection = document.querySelector('.recipe-section');
    if (!recipeSection) return;
    
    recipeSection.innerHTML = '';
    recipes.forEach(recipe => {
      const card = document.createElement('div');
      card.className = 'recipe-card';
      card.setAttribute('data-category', recipe.category);
      card.innerHTML = `
        <img src="${recipe.image_url || 'images/dish-1.jpg'}" alt="${recipe.title}">
        <h2>${recipe.title}</h2>
        <p>${recipe.description}</p>
        <div class="recipe-meta">
          <span>👤 ${recipe.username}</span>
          <span>⏱️ ${recipe.prep_time + recipe.cook_time} mins</span>
        </div>
        <a href="recipe-detail.html?id=${recipe.id}">View Recipe</a>
      `;
      recipeSection.appendChild(card);
    });
    updateRecipeCount();
  } catch (error) {
    console.error('Failed to load recipes:', error);
  }
}

// Filter recipes by category
function filterRecipes(category) {
  const filterBtns = document.querySelectorAll('.filter-btn');
  filterBtns.forEach(btn => btn.classList.remove('active'));
  event.target.classList.add('active');

  const recipeCards = document.querySelectorAll('.recipe-card');
  recipeCards.forEach(card => {
    if (category === 'all' || card.dataset.category === category) {
      card.classList.remove('hidden');
      card.style.display = 'block';
    } else {
      card.classList.add('hidden');
      card.style.display = 'none';
    }
  });

  updateRecipeCount();
}

// Update recipe count display
function updateRecipeCount() {
  const visible = [...document.querySelectorAll('.recipe-card')]
    .filter(card => !card.classList.contains('hidden'));
  const countDisplay = document.getElementById('recipe-count');
  if (countDisplay) {
    countDisplay.textContent = 
      `Showing ${visible.length} recipe${visible.length !== 1 ? 's' : ''}`;
  }
}

// Search recipes on listing page
function searchRecipes() {
  const filter = document.getElementById('recipe-search').value.trim().toLowerCase();
  const cards = document.querySelectorAll('.recipe-card');
  cards.forEach(card => {
    const title = card.querySelector('h2').textContent.toLowerCase();
    const desc  = card.querySelector('p').textContent.toLowerCase();
    if (title.includes(filter) || desc.includes(filter)) {
      card.classList.remove('hidden');
      card.style.display = 'block';
    } else {
      card.classList.add('hidden');
      card.style.display = 'none';
    }
  });
  updateRecipeCount();
}

// Handle home search form
function handleHomeSearch(event) {
  event.preventDefault();
  const q = document.getElementById('home-search').value.trim();
  if (!q) { alert('Please enter a search term.'); return; }
  window.location.href = `recipes.html?search=${encodeURIComponent(q)}`;
}

// DOMContentLoaded initialization
document.addEventListener('DOMContentLoaded', () => {
  updateNavigation();

  // Auth guard for add-recipe.html
  if (window.location.pathname.endsWith('add-recipe.html') && !isLoggedIn()) {
    window.location.href = 'login.html';
    return;
  }

  // Home page: load recipes
  if (window.location.pathname.endsWith('index.html') || window.location.pathname === '/') {
    loadRecipes();
  }

  // Recipes page: handle URL search param
  if (window.location.pathname.endsWith('recipes.html')) {
    const params = new URLSearchParams(window.location.search);
    const sq = params.get('search');
    if (sq) {
      document.getElementById('recipe-search').value = sq;
      searchRecipes();
    }
  }

  // Add-Recipe form handler
  if (window.location.pathname.endsWith('add-recipe.html')) {
    const form = document.getElementById('addRecipeForm');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      data.prep_time = +data.prep_time;
      data.cook_time = +data.cook_time;
      data.servings  = +data.servings;
      const res = await fetch(`${API_BASE}/recipes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(data)
      });
      const result = await res.json();
      if (res.ok) {
        alert('Recipe added successfully!');
        window.location.href = 'index.html';
      } else {
        alert(result.message || 'Failed to add recipe');
      }
    });
  }

  // Login form handler
  if (window.location.pathname.endsWith('login.html')) {
    const form = document.getElementById('login-form');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const { email, password } = Object.fromEntries(new FormData(form));
      const res = await fetch(`${API_BASE}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (res.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        window.location.href = 'index.html';
      } else {
        alert(data.message || 'Login failed');
      }
    });
  }

  // Signup form handler
  if (window.location.pathname.endsWith('signup.html')) {
    const form = document.getElementById('signup-form');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(form));
      if (fd.password !== fd['confirm-password']) {
        return alert('Passwords do not match');
      }
      const res = await fetch(`${API_BASE}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: fd.username,
          email: fd.email,
          password: fd.password
        })
      });
      const data = await res.json();
      if (res.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        window.location.href = 'index.html';
      } else {
        alert(data.message || 'Signup failed');
      }
    });
  }

  // Recipe search input Enter key
  const searchInput = document.getElementById('recipe-search');
  if (searchInput) {
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchRecipes();
      }
    });
  }

  // Initial recipe count update
  updateRecipeCount();
});

// Close mobile menu when clicking outside
document.addEventListener('click', event => {
  const navList = document.querySelector('.nav-list');
  const menuIcon = document.querySelector('.menu-icon');
  if (!navList.contains(event.target) && !menuIcon.contains(event.target)) {
    navList.classList.remove('active');
  }
});
