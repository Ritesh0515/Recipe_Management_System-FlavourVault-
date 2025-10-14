// script.js

// API base candidates (current origin first, then localhost)
const API_BASES = [
  "http://localhost:3000/api",
  `${window.location.origin}/api`,
];

let currentFilters = { category: 'all', diet: 'all', time: 'all' };

// Toast utility
function ensureToastContainer() {
  let c = document.querySelector(".toast-container");
  if (!c) {
    c = document.createElement("div");
    c.className = "toast-container";
    document.body.appendChild(c);
  }
  return c;
}
function showToast(message, type = "info", timeout = 2500) {
  const container = ensureToastContainer();
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, timeout);
}

// Helper to compute time bucket for filtering
function getTimeBucket(totalMins) {
  if (totalMins < 30) return "quick";
  if (totalMins <= 60) return "medium";
  return "long";
}
function filledHeartSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" fill="#ff4d4d" viewBox="0 0 24 24" width="24" height="24">
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41 0.81 4.5 2.09
      C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5
      c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>`;
}

function outlinedHeartSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#ff4d4d" stroke-width="2" viewBox="0 0 24 24" width="24" height="24">
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41 0.81 4.5 2.09
      C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5
      c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>`;
}

// Resilient API fetch: try multiple base URLs in order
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
  throw lastError || new Error("API fetch failed");
}

// ---------- Auth Utilities ----------
function isLoggedIn() {
  return localStorage.getItem("token") !== null;
}
function getCurrentUser() {
  const userStr = localStorage.getItem("user");
  return userStr ? JSON.parse(userStr) : null;
}
function logout() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  window.location.href = "index.html";
}

// Create a recipe card element, with optional Edit/Delete buttons
function createRecipeCard(r, isMine = false, isFavorited = false) {
  const card = document.createElement("div");
  card.className = "recipe-card";
  card.setAttribute("data-category", r.category || "all");
  card.setAttribute("data-diet", (r.diet || "all").toLowerCase().trim());
  const totalTime = (r.prep_time || 0) + (r.cook_time || 0);
  card.setAttribute("data-time", getTimeBucket(totalTime));

  card.innerHTML = `
    <img src="${r.image_url || "images/dish-1.jpg"}" alt="${r.title}">
    <button class="favorite-btn" data-id="${r.id
    }" aria-label="Favorite Recipe" aria-pressed="${isFavorited}">
      ${isFavorited ? filledHeartSVG() : outlinedHeartSVG()}
    </button>
    <h2>${r.title}</h2>
    <p>${r.description || ""}</p>
    <p class="recipe-author">By <strong>${r.username || "Unknown"}</strong></p>
    <div class="card-actions">
      <a href="recipe-detail.html?id=${r.id}">View</a>
      ${isMine
      ? `
        <button class="btn-secondary edit-btn" data-id="${r.id}">Edit</button>
        <button class="btn-danger delete-btn" data-id="${r.id}">Delete</button>
      `
      : ""
    }
    </div>`;

  if (isMine) {
    card.querySelector(".edit-btn").onclick = () => startEdit(r);
    card.querySelector(".delete-btn").onclick = () => deleteRecipe(r.id);
  }

  const favBtn = card.querySelector(".favorite-btn");
  favBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (!isLoggedIn()) {
      showToast("Please login to manage favorites.", "info");
      window.location.href = "login.html";
      return;
    }
    const recipeId = favBtn.dataset.id;
    try {
      if (favBtn.getAttribute("aria-pressed") === "true") {
        const res = await apiFetch(`/favorites/${recipeId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (res.ok) {
          favBtn.setAttribute("aria-pressed", "false");
          favBtn.innerHTML = outlinedHeartSVG();
          showToast("Removed from favorites", "success");
        } else {
          const data = await res.json();
          showToast(data.error || "Failed to remove favorite", "error");
        }
      } else {
        const res = await apiFetch("/favorites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
          body: JSON.stringify({ recipeId }),
        });
        if (res.ok) {
          favBtn.setAttribute("aria-pressed", "true");
          favBtn.innerHTML = filledHeartSVG();
          showToast("Added to favorites", "success");
        } else {
          const data = await res.json();
          showToast(data.error || "Failed to add favorite", "error");
        }
      }
    } catch {
      showToast("Network error managing favorites", "error");
    }
  });

  return card;
}

// --- Hardcoded featured recipes (always shown on home page) ---
// Load and render all recipes (featured)
async function loadFeaturedRecipes() {
  try {
    const response = await apiFetch("/recipes");
    const recipes = await response.json();
    const recipeSection = document.querySelector(".recipe-section");
    if (!recipeSection) return;

    let favoriteIds = [];
    if (isLoggedIn()) {
      const favRes = await apiFetch("/favorites", {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      if (favRes.ok) {
        const favList = await favRes.json();
        favoriteIds = favList.map((fav) => fav.id || fav.recipeId);
      }
    }

    if (Array.isArray(recipes) && recipes.length > 0) {
      recipeSection.innerHTML = "";
      recipes.forEach((recipe) => {
        const isFavorited = favoriteIds.includes(recipe.id);
        recipeSection.appendChild(createRecipeCard(recipe, false, isFavorited));
      });
    }
    updateRecipeCount();
  } catch (error) {
    console.error("Failed to load recipes:", error);
  }
}

async function loadMyRecipes() {
  if (!isLoggedIn()) return;
  const container = document.getElementById("my-recipes");
  if (!container) return;

  try {
    const res = await apiFetch("/my/recipes", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    const list = await res.json();

    const favRes = await apiFetch("/favorites", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    let favoriteIds = [];
    if (favRes.ok) {
      const favList = await favRes.json();
      favoriteIds = favList.map((fav) => fav.id || fav.recipeId);
    }

    container.innerHTML = "";
    if (!res.ok) {
      container.innerHTML = `<p class="section-subtitle">Failed to fetch recipes.</p>`;
      return;
    }
    if (!list.length) {
      document.getElementById("empty-mine").style.display = "block";
      return;
    }
    document.getElementById("empty-mine").style.display = "none";
    list.forEach((r) =>
      container.appendChild(
        createRecipeCard(r, true, favoriteIds.includes(r.id))
      )
    );
  } catch (error) {
    console.error("Failed to load my recipes:", error);
  }
}

// Delete a recipe and refresh lists
async function deleteRecipe(id) {
  if (!confirm("Are you sure you want to delete this recipe?")) return;

  try {
    await apiFetch(`/recipes/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    showToast("Recipe deleted successfully", "success");
    loadFeaturedRecipes();
    loadMyRecipes();
  } catch (error) {
    console.error("Failed to delete recipe:", error);
    showToast("Failed to delete recipe", "error");
  }
}

// Prefill the add-recipe form for editing
function startEdit(r) {
  localStorage.setItem("editingRecipe", JSON.stringify(r));
  window.location.href = "add-recipe.html";
}

// Toggle mobile menu visibility
function toggleMenu() {
  const navList = document.querySelector(".nav-list");
  navList.classList.toggle("active");
}

// Update navigation based on login status
function updateNavigation() {
  const navList = document.querySelector(".nav-list");
  if (!navList) return;
  const signupBtn = navList.querySelector(".signup-btn");

  if (isLoggedIn()) {
    const user = getCurrentUser();
    signupBtn.innerHTML = `
      <a href="add-recipe.html">Add Recipe</a>
      <a href="profile.html" class="nav-profile"><span class="nav-avatar">👤</span> ${user.username}</a>
      <a href="#" onclick="logout()">Logout</a>
    `;
  } else {
    signupBtn.innerHTML = `
      <a href="login.html">Login</a>
      <a href="signup.html">Sign Up</a>
    `;
  }
}

// Filter recipes by category
function filterRecipes(category, event) {
  // Remove all .filter-btn active classes
  document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
  if (event && event.target) event.target.classList.add('active');
  currentFilters.category = category;
  applyAllFilters();
}

function filterByDiet(diet, event) {
  // Remove all .diet-filter-btn active classes
  document.querySelectorAll('.diet-filter-btn').forEach(btn => btn.classList.remove('active'));
  if (event && event.target) event.target.classList.add('active');
  currentFilters.diet = diet;
  applyAllFilters();
}

function filterByTime(time, event) {
  // Remove all .time-filter-btn active classes
  document.querySelectorAll('.time-filter-btn').forEach(btn => btn.classList.remove('active'));
  if (event && event.target) event.target.classList.add('active');
  currentFilters.time = time;
  applyAllFilters();
}

// Apply all filters together
function applyAllFilters() {
  let visibleCount = 0;
  document.querySelectorAll(".recipe-card").forEach((card) => {
    const matchCat =
      currentFilters.category === "all" ||
      card.dataset.category === currentFilters.category;
    const matchDiet =
      currentFilters.diet === "all" ||
      (card.dataset.diet || "").toLowerCase().trim() === currentFilters.diet.toLowerCase().trim();

    const matchTime =
      currentFilters.time === "all" ||
      card.dataset.time === currentFilters.time;
    const show = matchCat && matchDiet && matchTime;
    card.style.display = show ? "block" : "none";
    card.classList.toggle("hidden", !show);
    if (show) visibleCount++;
  });
  updateRecipeCount();

  const noRecipesEl = document.getElementById("no-recipes");
  if (noRecipesEl) {
    noRecipesEl.style.display = visibleCount === 0 ? "block" : "none";
  }
}


// Update recipe count display
function updateRecipeCount() {
  const visible = [...document.querySelectorAll(".recipe-card")].filter(
    (card) =>
      !card.classList.contains("hidden") && card.style.display !== "none"
  );
  const countDisplay = document.getElementById("recipe-count");
  if (countDisplay) {
    countDisplay.textContent = `Showing ${visible.length} recipe${visible.length !== 1 ? "s" : ""
      }`;
  }
}

// Search recipes on listing page
function searchRecipes() {
  const filter = document
    .getElementById("recipe-search")
    .value.trim()
    .toLowerCase();
  const cards = document.querySelectorAll(".recipe-card");
  cards.forEach((card) => {
    const title = card.querySelector("h2").textContent.toLowerCase();
    const desc = card.querySelector("p").textContent.toLowerCase();
    if (title.includes(filter) || desc.includes(filter)) {
      card.classList.remove("hidden");
      card.style.display = "block";
    } else {
      card.classList.add("hidden");
      card.style.display = "none";
    }
  });
  updateRecipeCount();
}

// Handle home search form
function handleHomeSearch(event) {
  event.preventDefault();
  const q = document.getElementById("home-search").value.trim();
  if (!q) {
    alert("Please enter a search term.");
    return;
  }
  window.location.href = `recipes.html?search=${encodeURIComponent(q)}`;
}

// DOMContentLoaded initialization
document.addEventListener("DOMContentLoaded", () => {
  updateNavigation();

  // Auth guard for add-recipe.html
  if (window.location.pathname.endsWith("add-recipe.html") && !isLoggedIn()) {
    window.location.href = "login.html";
    return;
  }

  // Home page: load recipes
  if (
    window.location.pathname.endsWith("index.html") ||
    window.location.pathname === "/"
  ) {
    loadFeaturedRecipes();
  }

  // Recipes page: handle URL search param
  if (window.location.pathname.endsWith("recipes.html")) {
    loadFeaturedRecipes();
    const params = new URLSearchParams(window.location.search);
    const sq = params.get("search");
    if (sq) {
      setTimeout(() => {
        document.getElementById("recipe-search").value = sq;
        searchRecipes();
      }, 100);
    }
  }

  // ...existing code...

  // Load and render all user-created recipes (for recipes.html only)
  async function loadAllUserRecipes() {
    try {
      const response = await apiFetch("/recipes");
      const recipes = await response.json();
      const recipeSection = document.querySelector(".recipe-section");
      if (!recipeSection) return;
      recipeSection.innerHTML = "";
      if (Array.isArray(recipes) && recipes.length > 0) {
        recipes.forEach((recipe) => {
          recipeSection.appendChild(createRecipeCard(recipe));
        });
      }
      updateRecipeCount();
    } catch (error) {
      console.error("Failed to load recipes:", error);
    }
  }

  // Add-Recipe form handler
  const addRecipeForm = document.getElementById("addRecipeForm");
  if (addRecipeForm) {
    if (!isLoggedIn()) {
      window.location.href = "login.html";
      return;
    }

    // Check if we're editing
    const editingRecipe = localStorage.getItem("editingRecipe");
    if (editingRecipe) {
      const r = JSON.parse(editingRecipe);
      [
        "title",
        "description",
        "ingredients",
        "instructions",
        "category",
        "prep_time",
        "cook_time",
        "servings",
        "image_url",
        "video_url",
      ].forEach((f) => {
        const el = addRecipeForm.elements[f];
        if (el) el.value = r[f] || "";
      });

      // Add this for diet prefill
      const dietSelect = addRecipeForm.elements["diet"];
      if (dietSelect && r.diet) {
        dietSelect.value = r.diet;
      }

      addRecipeForm.dataset.editing = "1";
      addRecipeForm.dataset.id = r.id;
      localStorage.removeItem("editingRecipe");
    }


    // Live preview bindings
    const bind = (id, handler) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", handler);
    };
    bind("title", (e) => {
      const v = e.target.value.trim();
      const t = document.getElementById("preview-title");
      if (t) t.textContent = v || "Recipe Title";
    });
    bind("description", (e) => {
      const v = e.target.value.trim();
      const d = document.getElementById("preview-desc");
      if (d)
        d.textContent = v || "A short description of your delicious recipe.";
    });
    bind("category", (e) => {
      const v = e.target.value;
      const c = document.getElementById("preview-category");
      if (c) c.textContent = v || "Category";
    });
    const updateTime = () => {
      const prep = +document.getElementById("prep_time")?.value || 0;
      const cook = +document.getElementById("cook_time")?.value || 0;
      const t = document.getElementById("preview-time");
      if (t) t.textContent = `${prep + cook} mins`;
    };
    bind("prep_time", updateTime);
    bind("cook_time", updateTime);
    bind("image_url", (e) => {
      const v = e.target.value.trim();
      const img = document.getElementById("preview-image");
      if (img) img.src = v || "images/dish-1.jpg";
    });

    addRecipeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const form = e.target;
        const data = Object.fromEntries(new FormData(form));
        data.prep_time = +data.prep_time;
        data.cook_time = +data.cook_time;
        data.servings = +data.servings;

        const method = form.dataset.editing ? "PUT" : "POST";
        const url = form.dataset.editing
          ? `/recipes/${form.dataset.id}`
          : "/recipes";

        const res = await apiFetch(url, {
          method: method,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
          body: JSON.stringify(data),
        });
        const result = await res.json();
        if (res.ok) {
          showToast(
            form.dataset.editing
              ? "Recipe updated successfully!"
              : "Recipe added successfully!",
            "success"
          );
          loadFeaturedRecipes();
          loadMyRecipes();
          window.location.href = "recipes.html";
        } else {
          showToast(
            result.message || result.error || "Failed to save recipe",
            "error"
          );
        }
      } catch (err) {
        console.error(err);
        showToast(
          "Network error while saving recipe. Is the server running?",
          "error"
        );
      }
    });
  }

  // Profile page: load my recipes and favorites
  if (window.location.pathname.endsWith("profile.html")) {
    if (!isLoggedIn()) {
      window.location.href = "login.html";
      return;
    }
    // Fill hero
    const user = getCurrentUser();
    const nameEl = document.getElementById("profile-username");
    const emailEl = document.getElementById("profile-email");
    if (nameEl) nameEl.textContent = user?.username || "Your Profile";
    if (emailEl) emailEl.textContent = user?.email || "";
    // Tabs
    const tabs = document.querySelectorAll(".profile-tabs .tab");
    tabs.forEach((tab) =>
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const selected = tab.dataset.tab;
        document
          .querySelectorAll(".tab-panel")
          .forEach((p) => p.classList.remove("active"));
        document.getElementById(`tab-${selected}`)?.classList.add("active");
      })
    );
    loadProfile();
  }

  // Login form handler
  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const { email, password } = Object.fromEntries(new FormData(loginForm));
        const res = await apiFetch(`/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (res.ok) {
          localStorage.setItem("token", data.token);
          localStorage.setItem("user", JSON.stringify(data.user));
          showToast("Login successful! Redirecting...", "success");
          window.location.href = "index.html";
        } else {
          const msg = data.message || data.error || "Login failed";
          showToast(msg, "error");
        }
      } catch (err) {
        console.error(err);
        showToast(
          "Network error while logging in. Is the server running?",
          "error"
        );
      }
    });
  }

  // Signup form handler
  const signupForm = document.getElementById("signup-form");
  if (signupForm) {
    signupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const fd = Object.fromEntries(new FormData(signupForm));
        if (fd.password !== fd["confirm-password"]) {
          const status = document.getElementById("signup-status");
          if (status) status.textContent = "Passwords do not match";
          else alert("Passwords do not match");
          return;
        }
        const res = await apiFetch(`/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: fd.username,
            email: fd.email,
            password: fd.password,
          }),
        });
        const data = await res.json();
        if (res.ok && data.token) {
          localStorage.setItem("token", data.token);
          localStorage.setItem("user", JSON.stringify(data.user));
          showToast("Signup successful! Redirecting...", "success");
          window.location.href = "index.html";
        } else {
          const msg = data.message || data.error || "Signup failed";
          showToast(msg, "error");
        }
      } catch (err) {
        console.error(err);
        showToast(
          "Network error while signing up. Is the server running?",
          "error"
        );
      }
    });
  }

  // Optional health check to help diagnose "network error"
  apiFetch(`/health`)
    .then((r) => (r.ok ? null : Promise.reject()))
    .catch(() => {
      // only hint once on first load
      if (!sessionStorage.getItem("fv_api_hint")) {
        sessionStorage.setItem("fv_api_hint", "1");
        showToast(
          "Cannot reach API. Open site via http://localhost:3000",
          "error",
          4000
        );
      }
    });

  // Recipe search input Enter key
  const searchInput = document.getElementById("recipe-search");
  if (searchInput) {
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        searchRecipes();
      }
    });
  }

  // Initial recipe count update
  updateRecipeCount();
});

// Close mobile menu when clicking outside
document.addEventListener("click", (event) => {
  const navList = document.querySelector(".nav-list");
  const menuIcon = document.querySelector(".menu-icon");
  if (!navList.contains(event.target) && !menuIcon.contains(event.target)) {
    navList.classList.remove("active");
  }
});

// -------- Profile helpers --------
async function loadProfile() {
  try {
    await Promise.all([loadMyRecipes(), loadMyFavorites()]);
  } catch (e) {
    console.error("Failed to load profile", e);
  }
}

async function loadMyFavorites() {
  const container = document.getElementById("my-favorites");
  if (!container) return;
  container.innerHTML = "";
  const res = await apiFetch(`/favorites`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
  });
  const list = await res.json();
  if (!res.ok) {
    container.innerHTML = `<p class="section-subtitle">Failed to fetch favorites.</p>`;
    return;
  }
  if (!list.length) {
    document.getElementById("empty-favorites").style.display = "block";
    return;
  }
  document.getElementById("empty-favorites").style.display = "none";
  list.forEach((r) => container.appendChild(renderRecipeCard(r)));
}

function renderRecipeCard(recipe) {
  const card = document.createElement("div");
  card.className = "recipe-card";
  card.setAttribute("data-category", recipe.category || "");
  card.innerHTML = `
    <img src="${recipe.image_url || "images/dish-1.jpg"}" alt="${recipe.title}">
    <h2>${recipe.title}</h2>
    <p>${recipe.description || ""}</p>
    <a href="recipe-detail.html?id=${recipe.id}">View Recipe</a>
  `;
  return card;
}

function debugNewRecipe() {
  const cards = document.querySelectorAll('.recipe-card');
  console.log('=== NEW RECIPE DEBUG ===');
  console.log('Total cards found:', cards.length);
  
  cards.forEach((card, index) => {
    const title = card.querySelector('h2').textContent;
    const dietAttr = card.getAttribute('data-diet');
    console.log(`\nRecipe ${index + 1}: "${title}"`);
    console.log(`  data-diet: "${dietAttr}"`);
    console.log(`  data-category: "${card.getAttribute('data-category')}"`);
    console.log(`  data-time: "${card.getAttribute('data-time')}"`);
  });
  
  console.log('\nCurrent filters:', currentFilters);
}