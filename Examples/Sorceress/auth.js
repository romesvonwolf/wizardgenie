// ============================================
// SORCERESS EDITOR - Authentication Module
// ============================================

// ============================================
// GOOGLE ANALYTICS (gtag) - Global for Sorceress pages
// ============================================
(function initGoogleAnalytics() {
    try {
        const MEASUREMENT_ID = 'G-SH4B2ZX1R7';

        // Avoid double-loading if another script already set it up
        const existing = document.querySelector(`script[src*="googletagmanager.com/gtag/js"][src*="id=${MEASUREMENT_ID}"]`);
        if (!existing) {
            const gtagScript = document.createElement('script');
            gtagScript.async = true;
            gtagScript.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
            gtagScript.setAttribute('data-sorceress-gtag', 'true');
            document.head.appendChild(gtagScript);
        }

        // Standard gtag bootstrap
        window.dataLayer = window.dataLayer || [];
        function gtag(){ window.dataLayer.push(arguments); }
        window.gtag = window.gtag || gtag;
        window.gtag('js', new Date());
        window.gtag('config', MEASUREMENT_ID);
    } catch (e) {
        // Never block auth/page load if analytics fails
        console.warn('Google Analytics init failed:', e);
    }
})();

const SUPABASE_URL = 'https://vamrfbvqytbfjrlelvdo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZhbXJmYnZxeXRiZmpybGVsdmRvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0NjI4NTQsImV4cCI6MjA4MjAzODg1NH0.KnR_9DXQ5yHkqnPezJ31jO3gydm5gUlF5FXozOWcDTQ';

// Initialize Supabase client (use different name to avoid conflict with library global)
let _supabaseClient = null;

// Load Supabase JS SDK dynamically
async function loadSupabase() {
    if (_supabaseClient) return _supabaseClient;
    
    // Load Supabase from CDN if not already loaded
    if (typeof window.supabase === 'undefined' || !window.supabase?.createClient) {
        await new Promise((resolve, reject) => {
            // Check if script is already being loaded
            if (document.querySelector('script[src*="supabase"]')) {
                // Wait for it to load
                const checkLoaded = setInterval(() => {
                    if (window.supabase?.createClient) {
                        clearInterval(checkLoaded);
                        resolve();
                    }
                }, 50);
                setTimeout(() => {
                    clearInterval(checkLoaded);
                    reject(new Error('Supabase load timeout'));
                }, 5000);
                return;
            }
            
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
            script.onload = () => {
                // Wait a tick for the global to be available
                setTimeout(resolve, 10);
            };
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }
    
    _supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return _supabaseClient;
}

// Get current session
async function getSession() {
    const client = await loadSupabase();
    const { data: { session }, error } = await client.auth.getSession();
    if (error) {
        console.error('Error getting session:', error);
        return null;
    }
    return session;
}

// Get current user
async function getCurrentUser() {
    const session = await getSession();
    return session?.user || null;
}

// Sign in with email and password
async function signInWithEmail(email, password) {
    const client = await loadSupabase();
    const { data, error } = await client.auth.signInWithPassword({
        email,
        password
    });
    return { data, error };
}

// Site URL for redirects
const SITE_URL = 'https://sorceress.gamemaker.academy';

// Sign up with email and password
async function signUpWithEmail(email, password, displayName) {
    const client = await loadSupabase();
    const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
            data: {
                full_name: displayName,
                name: displayName
            },
            emailRedirectTo: SITE_URL + '/index.html'
        }
    });
    return { data, error };
}

// Sign in with Google
async function signInWithGoogle() {
    const client = await loadSupabase();
    const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
            redirectTo: SITE_URL + '/index.html'
        }
    });
    return { data, error };
}

// Reset password (send email)
async function resetPassword(email) {
    const client = await loadSupabase();
    const { data, error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: SITE_URL + '/reset-password.html'
    });
    return { data, error };
}

// Update password (after reset)
async function updatePassword(newPassword) {
    const client = await loadSupabase();
    const { data, error } = await client.auth.updateUser({
        password: newPassword
    });
    return { data, error };
}

// Sign out
async function signOut() {
    const client = await loadSupabase();
    const { error } = await client.auth.signOut();
    if (!error) {
        window.location.href = '/login.html';
    }
    return { error };
}

// Get user profile from database
async function getUserProfile() {
    const client = await loadSupabase();
    const user = await getCurrentUser();
    if (!user) return null;
    
    const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();
    
    if (error) {
        console.error('Error fetching profile:', error);
        return null;
    }
    return data;
}

// Update user profile
async function updateProfile(updates) {
    const client = await loadSupabase();
    const user = await getCurrentUser();
    if (!user) return { error: { message: 'Not authenticated' } };
    
    const { data, error } = await client
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select()
        .single();
    
    return { data, error };
}

// Auth state change listener
async function onAuthStateChange(callback) {
    const client = await loadSupabase();
    return client.auth.onAuthStateChange(callback);
}

// ============================================
// AUTH GUARD - Protect pages
// ============================================

// Check if user is authenticated, redirect to login if not
async function requireAuth() {
    const session = await getSession();
    
    if (!session) {
        // Not logged in - redirect to login
        const currentPage = window.location.pathname;
        // Don't redirect if already on login or auth-related pages
        if (!currentPage.includes('login.html') && 
            !currentPage.includes('signup.html') && 
            !currentPage.includes('reset-password.html') &&
            !currentPage.includes('forgot-password.html')) {
            window.location.href = '/login.html?redirect=' + encodeURIComponent(currentPage);
        }
        return false;
    }
    
    return true;
}

// Check if on login page and already authenticated
async function redirectIfAuthenticated() {
    const session = await getSession();
    
    if (session) {
        // Already logged in - check subscription and redirect
        await checkSubscriptionAndRedirect();
        return true;
    }
    
    return false;
}

// Check subscription and redirect appropriately
async function checkSubscriptionAndRedirect() {
    try {
        const status = await getSubscriptionStatus(true);
        
        if (status.isActive) {
            // Has active subscription - redirect to requested page or home
            const params = new URLSearchParams(window.location.search);
            const redirect = params.get('redirect') || '/index.html';
            window.location.href = redirect;
        } else {
            // No active subscription - redirect to billing
            window.location.href = '/billing.html?from=login';
        }
    } catch (error) {
        console.error('Error checking subscription:', error);
        // On error, just redirect to home
        window.location.href = '/index.html';
    }
}

// ============================================
// SUBSCRIPTION MANAGEMENT
// ============================================

// Cache subscription status to avoid repeated API calls
let subscriptionCache = null;
let subscriptionCacheTime = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// Get subscription status
async function getSubscriptionStatus(forceRefresh = false) {
    const user = await getCurrentUser();
    if (!user) {
        return { status: 'inactive', isActive: false };
    }
    
    // Check cache
    const now = Date.now();
    if (!forceRefresh && subscriptionCache && (now - subscriptionCacheTime) < CACHE_DURATION) {
        return subscriptionCache;
    }
    
    try {
        const response = await fetch('/.netlify/functions/get-subscription-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: user.id })
        });
        
        if (!response.ok) {
            throw new Error('Failed to fetch subscription status');
        }
        
        const data = await response.json();
        
        // Update cache
        subscriptionCache = data;
        subscriptionCacheTime = now;
        
        return data;
    } catch (error) {
        console.error('Error fetching subscription status:', error);
        return { status: 'unknown', isActive: false, error: error.message };
    }
}

// Check if user has an active subscription
async function hasActiveSubscription() {
    const status = await getSubscriptionStatus();
    console.log('[Auth] Subscription status check:', status);
    return status.isActive === true;
}

// Clear subscription cache (call after subscription changes)
function clearSubscriptionCache() {
    subscriptionCache = null;
    subscriptionCacheTime = 0;
}

// Export functions globally
window.SorceressAuth = {
    loadSupabase,
    getSession,
    getCurrentUser,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resetPassword,
    updatePassword,
    signOut,
    getUserProfile,
    updateProfile,
    onAuthStateChange,
    requireAuth,
    redirectIfAuthenticated,
    checkSubscriptionAndRedirect,
    getSubscriptionStatus,
    hasActiveSubscription,
    clearSubscriptionCache,
    SUPABASE_URL,
    SUPABASE_ANON_KEY
};

