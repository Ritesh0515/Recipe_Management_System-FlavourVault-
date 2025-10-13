// script.js - Optimized and fixed for recipe display and UI interactions

const API_BASES = [
  'http://localhost:3000/api',
  `${window.location.origin}/api`
];

// Toast utility
function ensureToastContainer() {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  return container;
}
function showToast(message, type = 'info', timeout = 2500) {
  const container = ensureToastContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), timeout);
}

async function apiFetch(endpoint, options) {
  let lastError;
  for (const base of API_BASES) {
    try {
      const res = await fetch(`${base}${endpoint}`, options);
      return res;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('API fetch failed');
}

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

function createRecipeCard(r, isMine = false) {
  const card = document.createElement('div');
  card.className = 'recipe-card';
  card.setAttribute('data-category', r.category || 'all');
  card.innerHTML = `
    <img src="${r.image_url || 'images/dish-1.jpg'}" alt="${r.title}">
    <h2>${r.title}</h2>
    <p>${r.description || ''}</p>
    <div class="card-actions">
      <a href="recipe-detail.html?id=${r.id}">View</a>
      ${isMine ? `
        <button class="btn-secondary edit-btn" data-id="${r.id}">Edit</button>
        <button class="btn-danger delete-btn" data-id="${r.id}">Delete</button>
      ` : ''}
    </div>`;
  if (isMine) {
    card.querySelector('.edit-btn').onclick = () => startEdit(r);
    card.querySelector('.delete-btn').onclick = () => deleteRecipe(r.id);
  }
  return card;
}

// Hardcoded featured recipes for homepage
const FEATURED_RECIPES = [
  {
    id: "featured-1",
    title: "Strawberry Custard",
    description: "Creamy homemade custard layered with fresh strawberries. A simple yet delightful dessert perfect for family gatherings.",
    image_url: "images/dish-1.jpg",
    category: "dessert",
  },
  {
    id: "featured-2",
    title: "Grilled Chicken",
    description: "Tender chicken marinated with aromatic spices and grilled to perfection. A fully and protein-rich main course.",
    image_url: "images/grilled-chicken.jpg",
    category: "main",
  },
  {
    id: "featured-3",
    title: "Fresh Salad",
    description: "Crisp mixed vegetables with a tangy dressing. Light, refreshing, and packed with nutrients - perfect to start any meal.",
    image_url: "images/dish-4.jpg",
    category: "appetizer",
  },
  {
    id: "featured-4",
    title: "Fresh Juice",
    description: "Natural fruit juice made from seasonal fruits. Refreshing, vitamin-rich, and naturally sweet - perfect for hot days. No preservatives.",
    image_url: "images/fresh-juice.jpg",
    category: "beverage",
  },
  // add any other featured static recipes similarly
];

async function loadFeaturedRecipes() {
  const recipeSection = document.querySelector('.recipe-section');
  if (!recipeSection) return;

  recipeSection.innerHTML = '';
  FEATURED_RECIPES.forEach(r => {
    recipeSection.appendChild(createRecipeCard(r));
  });
  updateRecipeCount();
}

async function loadAllRecipes() {
  const recipeSection = document.querySelector('.recipe-section');
  if (!recipeSection) return;

  try {
    const response = await apiFetch('/recipes');
    const userRecipes = response.ok ? await response.json() : [];

    // Combine hardcoded + user recipes, avoiding duplicates by id
    const combined = [...FEATURED_RECIPES];
    userRecipes.forEach(userR => {
      if (!combined.find(r => r.id === userR.id)) combined.push(userR);
    });

    recipeSection.innerHTML = '';
    combined.forEach(r => recipeSection.appendChild(createRecipeCard(r)));

    updateRecipeCount();
  } catch (error) {
    console.error('Failed loading recipes:', error);
  }
}

async function loadMyRecipes() {
  if (!isLoggedIn()) return;
  const container = document.getElementById('my-recipes');
  if (!container) return;
  try {
    const res = await apiFetch('/my/recipes', {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    if (!res.ok) {
      container.innerHTML = `<p>Failed to fetch recipes.</p>`;
      return;
    }
    const list = await res.json();
    container.innerHTML = '';
    if (!list.length) {
      document.getElementById('empty-mine').style.display = 'block';
      return;
    }
    document.getElementById('empty-mine').style.display = 'none';
    list.forEach(r => container.appendChild(createRecipeCard(r, true)));
  } catch {
    container.innerHTML = `<p>Error loading recipes.</p>`;
  }
}

async function deleteRecipe(id) {
  if (!confirm('Are you sure you want to delete this recipe?')) return;
  try {
    const res = await apiFetch(`/recipes/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    if (!res.ok) throw new Error('Failed to delete');
    showToast('Recipe deleted!', 'success');
    loadAllRecipes();
    loadMyRecipes();
  } catch {
    showToast('Delete failed', 'error');
  }
}

function startEdit(r) {
  localStorage.setItem('editingRecipe', JSON.stringify(r));
  window.location.href = 'add-recipe.html';
}

function updateNavigation() {
  const navList = document.querySelector('.nav-list');
  if (!navList) return;
  const signupBtn = navList.querySelector('.signup-btn');
  if (isLoggedIn()) {
    const user = getCurrentUser();
    signupBtn.innerHTML = `
    <a href="add-recipe.html">Add Recipe</a>
    <a href="profile.html" class="nav-profile"><span class="nav-avatar">👤</span>${user.username}</a>
    <a href="#" onclick="logout()">Logout</a>
    `;
  } else {
    signupBtn.innerHTML = `
    <a href="login.html">Login</a>
    <a href="signup.html">Sign Up</a>
    `;
  }
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = 'index.html';
}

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

function updateRecipeCount() {
  const visible = [...document.querySelectorAll('.recipe-card')].filter(c => !c.classList.contains('hidden') && c.style.display !== 'none');
  const countDisplay = document.getElementById('recipe-count');
  if (countDisplay) countDisplay.textContent = `Showing ${visible.length} recipe${visible.length !== 1 ? 's' : ''}`;
}

function searchRecipes() {
  const filter = document.getElementById('recipe-search').value.trim().toLowerCase();
  const cards = document.querySelectorAll('.recipe-card');
  cards.forEach(card => {
    const title = card.querySelector('h2').textContent.toLowerCase();
    const desc = card.querySelector('p').textContent.toLowerCase();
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

function handleHomeSearch(event) {
  event.preventDefault();
  const q = document.getElementById('home-search').value.trim();
  if (!q) {
    alert('Please enter a search term.');
    return;
  }
  window.location.href = `recipes.html?search=${encodeURIComponent(q)}`;
}

function toggleMenu() {
  const navList = document.querySelector('.nav-list');
  navList.classList.toggle('active');
}

document.addEventListener('DOMContentLoaded', () => {
  updateNavigation();

  // Page-dependent loading
  if (window.location.pathname.endsWith('index.html') || window.location.pathname === '/') {
    loadFeaturedRecipes();
  } else if (window.location.pathname.endsWith('recipes.html')) {
    loadAllRecipes();
    let params = new URLSearchParams(window.location.search);
    let searchQuery = params.get('search');
    if (searchQuery) {
      setTimeout(() => {
        document.getElementById('recipe-search').value = searchQuery;
        searchRecipes();
      }, 100);
    }
  } else if (window.location.pathname.endsWith('profile.html')) {
    if (!isLoggedIn()) window.location.href = 'login.html';
    else loadMyRecipes();
  } else if (window.location.pathname.endsWith('add-recipe.html')) {
    if (!isLoggedIn()) window.location.href = 'login.html';
  }

  // Event listeners
  const loginForm = document.getElementById('login-form');
  if (loginForm)
    loginForm.addEventListener('submit', e => {
      e.preventDefault();
      // login processing here...
    });
  const signupForm = document.getElementById('signup-form');
  if (signupForm)
    signupForm.addEventListener('submit', e => {
      e.preventDefault();
      // signup processing here...
    });

  const recipeSearchInput = document.getElementById('recipe-search');
  if (recipeSearchInput) {
    recipeSearchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchRecipes();
      }
    });
  }
  
  updateRecipeCount();
});

// Close mobile menu when clicking outside
document.addEventListener('click', e => {
  const navList = document.querySelector('.nav-list');
  const menuIcon = document.querySelector('.menu-icon');
  if (!navList.contains(e.target) && !menuIcon.contains(e.target)) navList.classList.remove('active');
});
