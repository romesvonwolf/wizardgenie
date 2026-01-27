// Shared Navigation Header for Sorceress Game Engine
// This file is included in all editor/game pages

// ========================================
// Authentication Check (Soft Auth - Allow Browsing)
// ========================================
// Pages that are auth-related (don't show nav)
const AUTH_PAGES = ['login.html', 'signup.html', 'forgot-password.html', 'reset-password.html'];

// Check if user is logged in (doesn't redirect)
async function isAuthenticated() {
    if (typeof SorceressAuth === 'undefined') {
        return false;
    }
    try {
        const session = await SorceressAuth.getSession();
        return !!session;
    } catch (error) {
        console.error('Auth check failed:', error);
        return false;
    }
}

// Require auth for an action - shows modal if not logged in
// Returns true if authenticated, false if not (and shows login prompt)
async function requireAuthForAction(actionName = 'use this feature') {
    const authenticated = await isAuthenticated();
    if (authenticated) {
        return true;
    }
    
    // Show login modal
    showLoginModal(actionName);
    return false;
}

// Require subscription for an action - shows upgrade modal if not subscribed
// Returns true if subscribed, false if not (and shows subscribe prompt)
async function requireSubscriptionForAction(actionName = 'use this feature') {
    console.log('[Subscription Check] Checking for action:', actionName);
    
    // First check if authenticated
    const authenticated = await isAuthenticated();
    if (!authenticated) {
        console.log('[Subscription Check] Not authenticated, showing login modal');
        showLoginModal(actionName);
        return false;
    }
    
    // Check subscription status
    if (typeof SorceressAuth !== 'undefined' && SorceressAuth.hasActiveSubscription) {
        try {
            const hasSubscription = await SorceressAuth.hasActiveSubscription();
            console.log('[Subscription Check] Has active subscription:', hasSubscription);
            
            if (hasSubscription) {
                return true;
            }
        } catch (error) {
            console.error('[Subscription Check] Error checking subscription:', error);
        }
    } else {
        console.warn('[Subscription Check] SorceressAuth not available');
    }
    
    // Show subscription modal
    console.log('[Subscription Check] No subscription, showing modal');
    showSubscriptionModal(actionName);
    return false;
}

// Show subscription upgrade modal
function showSubscriptionModal(actionName) {
    // Remove existing modal if any
    const existing = document.getElementById('sorceress-subscription-modal');
    if (existing) existing.remove();
    
    const modalHTML = `
        <div id="sorceress-subscription-modal" class="sorceress-login-modal">
            <div class="login-modal-content" style="max-width: 550px;">
                <button class="login-modal-close" onclick="closeSubscriptionModal()">×</button>
                <div class="login-modal-icon">✨</div>
                <h2>Lifetime Access Required</h2>
                <p>You need lifetime access to ${actionName}</p>
                
                <div style="display: flex; justify-content: center; margin: 20px 0;">
                    <!-- Lifetime Access -->
                    <div style="background: rgba(168, 85, 247, 0.1); border: 2px solid #a855f7; border-radius: 12px; padding: 20px 30px; text-align: center; position: relative; cursor: pointer; transition: all 0.2s; max-width: 280px;" onclick="goToSubscribe()" onmouseover="this.style.boxShadow='0 0 20px rgba(168,85,247,0.3)'" onmouseout="this.style.boxShadow='none'">
                        <div style="position: absolute; top: -10px; left: 50%; transform: translateX(-50%); background: linear-gradient(135deg, #a855f7, #6c5ce7); color: #fff; padding: 3px 10px; border-radius: 10px; font-size: 0.7rem; font-weight: 700;">⭐ EARLY SUPPORTER</div>
                        <div style="font-size: 0.9rem; color: #888; margin-bottom: 5px;">Game Creation Suite</div>
                        <div style="font-size: 1.8rem; font-weight: bold; color: #a855f7;">$49<span style="font-size: 0.9rem; font-weight: normal; color: #888;"> lifetime</span></div>
                        <div style="font-size: 0.8rem; color: #00ff88; font-weight: 600; margin-top: 5px;">⭐ Early supporter lifetime pricing</div>
                        <button style="margin-top: 12px; background: linear-gradient(135deg, #6c5ce7, #a855f7); color: white; border: none; padding: 10px 24px; border-radius: 6px; cursor: pointer; font-weight: 600; width: 100%;">Buy Lifetime Access</button>
                    </div>
                </div>
                
                <div class="login-modal-buttons">
                    <button class="login-btn-email" onclick="closeSubscriptionModal()">
                        Maybe Later
                    </button>
                </div>
                
                <p style="font-size: 11px; color: #666; margin-top: 15px;">
                    One-time purchase. Access never expires.
                </p>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Close on backdrop click
    document.getElementById('sorceress-subscription-modal').addEventListener('click', (e) => {
        if (e.target.id === 'sorceress-subscription-modal') {
            closeSubscriptionModal();
        }
    });
    
    // Close on Escape
    document.addEventListener('keydown', function escHandler(e) {
        if (e.key === 'Escape') {
            closeSubscriptionModal();
            document.removeEventListener('keydown', escHandler);
        }
    });
}

function closeSubscriptionModal() {
    const modal = document.getElementById('sorceress-subscription-modal');
    if (modal) modal.remove();
}

function goToSubscribe() {
    window.location.href = '/billing.html';
}

// Show inline login modal
function showLoginModal(actionName) {
    // Remove existing modal if any
    const existing = document.getElementById('sorceress-login-modal');
    if (existing) existing.remove();
    
    const modalHTML = `
        <div id="sorceress-login-modal" class="sorceress-login-modal">
            <div class="login-modal-content">
                <button class="login-modal-close" onclick="closeLoginModal()">×</button>
                <div class="login-modal-icon">🔮</div>
                <h2>Sign In Required</h2>
                <p>You need to sign in to ${actionName}</p>
                <div class="login-modal-buttons">
                    <button class="login-btn-google" onclick="handleQuickGoogleLogin()">
                        <svg width="18" height="18" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                        </svg>
                        Continue with Google
                    </button>
                    <button class="login-btn-email" onclick="goToLoginPage()">
                        ✉️ Sign in with Email
                    </button>
                </div>
                <p class="login-modal-footer">
                    New here? <a href="/login.html" onclick="closeLoginModal()">Create an account</a>
                </p>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Close on backdrop click
    document.getElementById('sorceress-login-modal').addEventListener('click', (e) => {
        if (e.target.id === 'sorceress-login-modal') {
            closeLoginModal();
        }
    });
    
    // Close on Escape
    document.addEventListener('keydown', function escHandler(e) {
        if (e.key === 'Escape') {
            closeLoginModal();
            document.removeEventListener('keydown', escHandler);
        }
    });
}

function closeLoginModal() {
    const modal = document.getElementById('sorceress-login-modal');
    if (modal) modal.remove();
}

async function handleQuickGoogleLogin() {
    if (typeof SorceressAuth !== 'undefined') {
        await SorceressAuth.signInWithGoogle();
    } else {
        window.location.href = '/login.html';
    }
}

function goToLoginPage() {
    const currentPath = window.location.pathname;
    window.location.href = '/login.html?redirect=' + encodeURIComponent(currentPath);
}

// Make functions globally available
window.requireAuthForAction = requireAuthForAction;
window.requireSubscriptionForAction = requireSubscriptionForAction;
window.isAuthenticated = isAuthenticated;
window.showLoginModal = showLoginModal;
window.closeLoginModal = closeLoginModal;
window.showSubscriptionModal = showSubscriptionModal;
window.closeSubscriptionModal = closeSubscriptionModal;
window.goToSubscribe = goToSubscribe;

// ========================================
// API Key Management (localStorage-based)
// ========================================
const SorceressAPI = {
    STORAGE_KEY: 'sorceress_replicate_api_key',
    
    getApiKey() {
        return localStorage.getItem(this.STORAGE_KEY) || '';
    },
    
    setApiKey(key) {
        if (key && key.trim()) {
            localStorage.setItem(this.STORAGE_KEY, key.trim());
            return true;
        }
        return false;
    },
    
    clearApiKey() {
        localStorage.removeItem(this.STORAGE_KEY);
    },
    
    hasApiKey() {
        const key = this.getApiKey();
        return key && key.length > 0;
    },
    
    // Validate key format (Replicate keys start with 'r8_')
    isValidFormat(key) {
        return key && key.startsWith('r8_') && key.length > 10;
    }
};

// Make globally available
window.SorceressAPI = SorceressAPI;

const SorceressNav = {
    // ==========
    // NAV GROUPS
    // ==========
    // Categories:
    // - works: works with no local server and no Replicate key
    // - replicate: requires Replicate API key
    // - server: requires Sorceress local server
    // - extras: handy extras
    //
    // Some tools can be both server + replicate; those will be styled with both badges.
    worksPages: [
        { id: 'spelljammer', name: 'Spelljammer', file: 'spelljammer.html', tags: ['works'] },
        { id: 'particle', name: 'Particle Designer', file: 'particle-designer.html', tags: ['works'] },
        { id: 'sprite', name: 'Sprite Analyzer', file: 'spritesheet-analyzer.html', tags: ['works'] },
        { id: 'spritely', name: 'Spritely', file: 'spritely.html', tags: ['works'] },
        { id: 'sfx', name: 'SFX', file: 'sfx-editor.html', tags: ['works'] },
        { id: 'tilesets', name: 'Tilesets', file: 'tileset-generator.html', tags: ['works'] },
        { id: 'paint', name: 'Paint', file: 'paint.html', tags: ['works'] },
        { id: 'slicer', name: 'Slicer', file: 'slicer.html', tags: ['works'] }
    ],

    replicatePages: [
        { id: 'bg-remover', name: 'BG Remover', file: 'bg-remover.html', tags: ['replicate'] },
        { id: 'expander', name: 'Expander', file: 'expander.html', tags: ['replicate'] },
        { id: 'imgen', name: 'ImGen', file: 'imgen.html', tags: ['replicate', 'server'] },
        { id: 'vidgen', name: 'VidGen', file: 'vidgen.html', tags: ['replicate', 'server'] }
    ],

    serverPages: [
        { id: 'make-games', name: 'Games', file: 'make-games.html', tags: ['server'] },
        { id: 'layout', name: 'Layout', file: 'layout.html', tags: ['server'] },
        { id: 'deploy', name: 'Deploy', file: 'deploy.html', tags: ['server'] }
    ],
    
    extrasPages: [
        { id: 'chat', name: 'Chat', file: 'chat.html', tags: ['extras'] },
        { id: 'utils', name: 'Utils', file: 'utils.html', tags: ['extras'] },
        { id: 'notes', name: 'Notes', file: 'notes.html', tags: ['extras'] }
    ],
    
    get pages() {
        return [...this.worksPages, ...this.replicatePages, ...this.serverPages, ...this.extrasPages];
    },
    
    getCurrentPage() {
        const path = window.location.pathname;
        const filename = path.substring(path.lastIndexOf('/') + 1);
        return this.pages.find(p => p.file === filename)?.id || 'game';
    },
    
    // Settings Modal Methods
    openSettings() {
        const modal = document.getElementById('sorceress-settings-modal');
        const input = document.getElementById('replicate-api-key');
        if (modal && input) {
            input.value = SorceressAPI.getApiKey();
            modal.style.display = 'flex';
            this.updateApiKeyStatus();
        }
    },
    
    closeSettings() {
        const modal = document.getElementById('sorceress-settings-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    },
    
    toggleKeyVisibility() {
        const input = document.getElementById('replicate-api-key');
        if (input) {
            input.type = input.type === 'password' ? 'text' : 'password';
        }
    },
    
    saveSettings() {
        const input = document.getElementById('replicate-api-key');
        if (input) {
            const key = input.value.trim();
            if (key) {
                if (SorceressAPI.isValidFormat(key)) {
                    SorceressAPI.setApiKey(key);
                    this.updateApiKeyStatus('✅ API key saved successfully!', 'success');
                } else {
                    this.updateApiKeyStatus('⚠️ Invalid key format. Replicate keys start with "r8_"', 'warning');
                }
            } else {
                this.updateApiKeyStatus('❌ Please enter an API key', 'error');
            }
        }
    },
    
    clearApiKey() {
        SorceressAPI.clearApiKey();
        const input = document.getElementById('replicate-api-key');
        if (input) input.value = '';
        this.updateApiKeyStatus('🗑️ API key cleared', 'info');
    },
    
    updateApiKeyStatus(message, type) {
        const status = document.getElementById('api-key-status');
        if (status) {
            if (message) {
                status.textContent = message;
                status.className = 'api-key-status ' + (type || '');
            } else {
                // Default status check
                if (SorceressAPI.hasApiKey()) {
                    const key = SorceressAPI.getApiKey();
                    const masked = key.substring(0, 6) + '...' + key.substring(key.length - 4);
                    status.textContent = '✅ Key configured: ' + masked;
                    status.className = 'api-key-status success';
                } else {
                    status.textContent = '⚠️ No API key configured';
                    status.className = 'api-key-status warning';
                }
            }
        }
    },
    
    async loadUserInfo() {
        if (typeof SorceressAuth === 'undefined') return;
        
        try {
            const user = await SorceressAuth.getCurrentUser();
            if (user) {
                const avatarEl = document.getElementById('user-avatar');
                const dropdownNameEl = document.getElementById('dropdown-user-name');
                const dropdownSubEl = document.getElementById('dropdown-subscription');
                const upgradeEl = document.getElementById('dropdown-upgrade');
                const manageEl = document.getElementById('dropdown-manage');
                const adminDashboardEl = document.getElementById('dropdown-admin-dashboard');
                const adminSalesEl = document.getElementById('dropdown-admin-sales');
                const adminUsersEl = document.getElementById('dropdown-admin-users');
                const adminDividerEl = document.getElementById('dropdown-admin-divider');
                const navUpgradeBtn = document.getElementById('nav-upgrade-btn');
                
                // Get display name from user metadata or email
                const displayName = user.user_metadata?.full_name || 
                                   user.user_metadata?.name || 
                                   user.email?.split('@')[0] || 
                                   'User';

                const isAdmin = (user.email || '').toLowerCase() === 'email@arron.cool';
                
                // Show name in dropdown
                if (dropdownNameEl) dropdownNameEl.textContent = displayName;
                
                // Set avatar (use first letter or profile image)
                if (avatarEl) {
                    if (user.user_metadata?.avatar_url) {
                        avatarEl.innerHTML = `<img src="${user.user_metadata.avatar_url}" alt="Avatar" class="avatar-img">`;
                    } else {
                        avatarEl.textContent = displayName.charAt(0).toUpperCase();
                    }
                }

                // Admin-only links
                if (adminDashboardEl) adminDashboardEl.classList.toggle('hidden', !isAdmin);
                if (adminSalesEl) adminSalesEl.classList.toggle('hidden', !isAdmin);
                if (adminUsersEl) adminUsersEl.classList.toggle('hidden', !isAdmin);
                if (adminDividerEl) adminDividerEl.classList.toggle('hidden', !isAdmin);
                
                // Load subscription status
                if (SorceressAuth.getSubscriptionStatus) {
                    const subStatus = await SorceressAuth.getSubscriptionStatus();
                    
                    if (dropdownSubEl) {
                        if (subStatus.isActive) {
                            dropdownSubEl.textContent = '✨ Pro Account';
                            dropdownSubEl.classList.add('active');
                            if (upgradeEl) upgradeEl.classList.add('hidden');
                            if (manageEl) manageEl.classList.remove('hidden');
                            if (navUpgradeBtn) navUpgradeBtn.classList.add('hidden');
                        } else {
                            dropdownSubEl.textContent = 'Free Account';
                            dropdownSubEl.classList.remove('active');
                            if (upgradeEl) upgradeEl.classList.remove('hidden');
                            if (manageEl) manageEl.classList.add('hidden');
                            if (navUpgradeBtn) navUpgradeBtn.classList.remove('hidden');
                        }
                    }
                }
            }
        } catch (error) {
            console.error('Error loading user info:', error);
        }
    },
    
    toggleUserMenu() {
        const dropdown = document.getElementById('user-dropdown');
        if (dropdown) {
            dropdown.classList.toggle('show');
        }
        
        // Close dropdown when clicking outside
        const closeHandler = (e) => {
            if (!e.target.closest('.nav-user-menu')) {
                dropdown?.classList.remove('show');
                document.removeEventListener('click', closeHandler);
            }
        };
        setTimeout(() => document.addEventListener('click', closeHandler), 0);
    },
    
    async logout() {
        if (typeof SorceressAuth !== 'undefined') {
            await SorceressAuth.signOut();
        } else {
            window.location.href = '/login.html';
        }
    },
    
    async openAvatarUpload() {
        // Close dropdown
        document.getElementById('user-dropdown')?.classList.remove('show');
        
        // Check if logged in
        if (typeof SorceressAuth === 'undefined') {
            showLoginModal('upload a profile photo');
            return;
        }
        
        const user = await SorceressAuth.getCurrentUser();
        if (!user) {
            showLoginModal('upload a profile photo');
            return;
        }
        
        // Create and show modal
        const existingModal = document.getElementById('avatar-upload-modal');
        if (existingModal) existingModal.remove();
        
        const currentAvatar = user.user_metadata?.avatar_url || user.user_metadata?.picture || null;
        
        const modalHTML = `
            <div id="avatar-upload-modal" class="sorceress-login-modal">
                <div class="login-modal-content" style="max-width: 400px;">
                    <button class="login-modal-close" onclick="SorceressNav.closeAvatarModal()">×</button>
                    <div class="login-modal-icon">📷</div>
                    <h2>Profile Photo</h2>
                    <p>Upload a new profile photo</p>
                    
                    <div style="margin: 20px 0; text-align: center;">
                        <div id="avatar-preview" style="width: 120px; height: 120px; border-radius: 50%; margin: 0 auto 15px; background: linear-gradient(135deg, #ff44ff, #44ffff); display: flex; align-items: center; justify-content: center; font-size: 48px; color: #000; overflow: hidden;">
                            ${currentAvatar ? `<img src="${currentAvatar}" style="width: 100%; height: 100%; object-fit: cover;">` : user.email?.charAt(0).toUpperCase() || '?'}
                        </div>
                        <input type="file" id="avatar-file-input" accept="image/*" style="display: none;" onchange="SorceressNav.handleAvatarSelect(event)">
                        <button onclick="document.getElementById('avatar-file-input').click()" style="background: #333; border: 1px solid #555; color: #fff; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-size: 14px;">
                            Choose Image
                        </button>
                    </div>
                    
                    <div id="avatar-upload-status" style="margin: 15px 0; text-align: center; font-size: 13px; color: #888;"></div>
                    
                    <div style="display: flex; gap: 10px; justify-content: center;">
                        <button id="avatar-save-btn" onclick="SorceressNav.saveAvatar()" style="background: linear-gradient(135deg, #44ff44, #00cc88); border: none; color: #000; padding: 12px 30px; border-radius: 8px; cursor: pointer; font-weight: 600; display: none;">
                            Save Photo
                        </button>
                        <button onclick="SorceressNav.closeAvatarModal()" style="background: #333; border: 1px solid #444; color: #aaa; padding: 12px 20px; border-radius: 8px; cursor: pointer;">
                            Cancel
                        </button>
                    </div>
                </div>
            </div>
        `;
        
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        
        // Close on backdrop click
        document.getElementById('avatar-upload-modal').addEventListener('click', (e) => {
            if (e.target.id === 'avatar-upload-modal') {
                SorceressNav.closeAvatarModal();
            }
        });
    },
    
    closeAvatarModal() {
        const modal = document.getElementById('avatar-upload-modal');
        if (modal) modal.remove();
        this.pendingAvatarFile = null;
    },
    
    pendingAvatarFile: null,
    
    handleAvatarSelect(event) {
        const file = event.target.files[0];
        if (!file) return;
        
        // Check file size (max 2MB)
        if (file.size > 2 * 1024 * 1024) {
            document.getElementById('avatar-upload-status').innerHTML = '<span style="color: #ff6666;">Image must be less than 2MB</span>';
            return;
        }
        
        // Check file type
        if (!file.type.startsWith('image/')) {
            document.getElementById('avatar-upload-status').innerHTML = '<span style="color: #ff6666;">Please select an image file</span>';
            return;
        }
        
        this.pendingAvatarFile = file;
        
        // Show preview
        const reader = new FileReader();
        reader.onload = (e) => {
            document.getElementById('avatar-preview').innerHTML = `<img src="${e.target.result}" style="width: 100%; height: 100%; object-fit: cover;">`;
            document.getElementById('avatar-save-btn').style.display = 'block';
            document.getElementById('avatar-upload-status').innerHTML = '<span style="color: #44ff44;">Image selected - click Save to upload</span>';
        };
        reader.readAsDataURL(file);
    },
    
    async saveAvatar() {
        if (!this.pendingAvatarFile) return;
        
        const statusEl = document.getElementById('avatar-upload-status');
        const saveBtn = document.getElementById('avatar-save-btn');
        
        statusEl.innerHTML = '<span style="color: #888;">Uploading...</span>';
        saveBtn.disabled = true;
        
        try {
            const client = await SorceressAuth.loadSupabase();
            const user = await SorceressAuth.getCurrentUser();
            
            if (!user) throw new Error('Not logged in');
            
            // Upload to Supabase storage
            const fileName = `${user.id}/avatar_${Date.now()}.${this.pendingAvatarFile.name.split('.').pop()}`;
            
            const { data, error: uploadError } = await client.storage
                .from('avatars')
                .upload(fileName, this.pendingAvatarFile, { upsert: true });
            
            if (uploadError) throw uploadError;
            
            // Get public URL
            const avatarUrl = `${SorceressAuth.SUPABASE_URL}/storage/v1/object/public/avatars/${fileName}`;
            
            // Update user metadata
            const { error: updateError } = await client.auth.updateUser({
                data: { avatar_url: avatarUrl }
            });
            
            if (updateError) throw updateError;
            
            statusEl.innerHTML = '<span style="color: #44ff44;">✓ Profile photo updated!</span>';
            
            // Update the nav avatar
            const navAvatar = document.getElementById('user-avatar');
            if (navAvatar) {
                navAvatar.innerHTML = `<img src="${avatarUrl}" alt="Avatar" class="avatar-img">`;
            }
            
            // Close modal after a moment
            setTimeout(() => {
                this.closeAvatarModal();
            }, 1500);
            
        } catch (error) {
            console.error('Error uploading avatar:', error);
            statusEl.innerHTML = `<span style="color: #ff6666;">Error: ${error.message}</span>`;
            saveBtn.disabled = false;
        }
    },
    
    async openDataFolder() {
        const serverUrl = localStorage.getItem('sorceress_server_url') || 'http://localhost:8080';
        try {
            const response = await fetch(serverUrl + '/api/open-folder');
            if (!response.ok) {
                throw new Error('Server error');
            }
        } catch (e) {
            alert('Could not open folder. Make sure your local server is running.\n\nConfigure it in Settings.');
        }
    },
    
    inject() {
        const currentPage = this.getCurrentPage();
        const currentPath = window.location.pathname;
        const currentFile = currentPath.substring(currentPath.lastIndexOf('/') + 1) || 'index.html';
        const isHome = currentFile === 'index.html' || currentFile === '';
        const isSettings = currentFile === 'settings.html';
        
        const linkClass = (page) => {
            const tags = page.tags || [];
            const tagClasses = tags.map(t => `nav-${t}`).join(' ');
            return `nav-link ${tagClasses} ${currentPage === page.id ? 'active' : ''}`.trim();
        };

        const renderPages = (pages) => pages.map(page => `
                    <a href="${page.file}" class="${linkClass(page)}">
                        ${page.name}
                    </a>
                `).join('');
        
        const navHTML = `<div class="sorceress-nav">
                <a href="index.html" class="nav-logo ${isHome ? 'active' : ''}" title="Home">
                    <img src="logo.png" alt="Sorceress" class="nav-logo-img">
                </a>
                ${renderPages(this.worksPages)}
                <div class="nav-divider" title="Requires Replicate key / local server"></div>
                ${renderPages(this.replicatePages)}
                <div class="nav-divider" title="Requires local server"></div>
                ${renderPages(this.serverPages)}
                <div class="nav-divider" title="Extras"></div>
                ${renderPages(this.extrasPages)}
                <div class="nav-spacer"></div>
                <button class="nav-folder-btn" onclick="SorceressNav.openDataFolder()" title="Open Sorceress Data Folder">
                    📁
                </button>
                <a href="settings.html" class="nav-settings ${isSettings ? 'active' : ''}" title="Settings & Configuration" onclick="return SorceressNav.goToSettings(event)">
                    ⚙️
                </a>
                <div class="nav-user-menu" id="nav-user-info">
                    <a href="/billing.html" class="nav-upgrade-btn hidden" id="nav-upgrade-btn">Upgrade</a>
                    <button class="user-avatar-btn" id="user-avatar" onclick="SorceressNav.toggleUserMenu()">👤</button>
                    <div class="user-dropdown" id="user-dropdown">
                        <div class="dropdown-user-info" id="dropdown-user-name"></div>
                        <div class="dropdown-subscription" id="dropdown-subscription"></div>
                        <a href="/billing.html" class="dropdown-upgrade" id="dropdown-upgrade">✨ Upgrade to Pro</a>
                        <a href="/billing.html" class="dropdown-manage" id="dropdown-manage">⚙️ Account / Billing</a>
                        <button onclick="SorceressNav.openAvatarUpload()" class="dropdown-link" style="width: 100%; text-align: left; background: none; border: none; cursor: pointer; font-family: inherit;">📷 Change Profile Photo</button>
                        <div class="dropdown-divider hidden" id="dropdown-admin-divider"></div>
                        <a href="/dashboard.html" class="dropdown-link hidden" id="dropdown-admin-dashboard">📈 Dashboard</a>
                        <a href="/sales-reports.html" class="dropdown-link hidden" id="dropdown-admin-sales">📊 Sales Reports</a>
                        <a href="/users.html" class="dropdown-link hidden" id="dropdown-admin-users">👥 Users</a>
                        <div class="dropdown-divider"></div>
                        <a href="https://gamemaker.academy/" target="_blank" class="dropdown-link">🎓 Gamemaker Academy</a>
                        <a href="https://magicka.games/" target="_blank" class="dropdown-link">🎮 Magicka Games</a>
                        <a href="https://gamemaker.academy/contact" target="_blank" class="dropdown-link">❓ Help / Contact</a>
                        <button onclick="SorceressNav.logout()" class="dropdown-signout">Sign Out</button>
                    </div>
                </div>
            </div>`;
        
        // Insert at the top of body
        document.body.insertAdjacentHTML('afterbegin', navHTML);
        
        // Add styles if not already present
        if (!document.getElementById('sorceress-nav-styles')) {
            this.injectStyles();
        }
    },
    
    // Settings requires login
    async goToSettings(event) {
        event.preventDefault();
        const authed = await isAuthenticated();
        if (authed) {
            window.location.href = 'settings.html';
        } else {
            showLoginModal('access settings');
        }
        return false;
    },
    
    injectStyles() {
        const style = document.createElement('style');
        style.id = 'sorceress-nav-styles';
        style.textContent = `
            .sorceress-nav {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                background: rgba(0, 0, 0, 0.9);
                padding: 8px 15px;
                display: flex;
                gap: 10px;
                align-items: center;
                border-bottom: 2px solid #333;
                z-index: 10000;
                font-family: 'Courier New', monospace;
                font-size: 11px;
            }
            
            .nav-spacer {
                flex: 1;
                min-width: 20px;
            }

            .nav-divider {
                width: 1px;
                height: 22px;
                background: rgba(255, 255, 255, 0.15);
                margin: 0 4px;
                flex-shrink: 0;
            }
            
            .nav-utility {
                background: #2a2a2a;
                border-color: #555;
            }
            
            .nav-utility:hover {
                background: #3a3a3a;
                border-color: #44ff44;
            }
            
            .nav-utility.active {
                background: #44ff44;
                color: #000;
                font-weight: bold;
            }
            
            .nav-folder-btn {
                background: #333;
                border: 1px solid #555;
                color: #fff;
                padding: 5px 10px;
                border-radius: 3px;
                cursor: pointer;
                font-size: 13px;
                flex-shrink: 0;
                transition: all 0.2s;
            }
            
            .nav-folder-btn:hover {
                background: #444;
                border-color: #44ff44;
            }
            
            .nav-settings {
                background: #333;
                border: 1px solid #555;
                color: #fff;
                padding: 5px 12px;
                border-radius: 3px;
                cursor: pointer;
                font-size: 14px;
                min-width: 40px;
                max-width: 40px;
                width: 40px;
                flex-shrink: 0;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                text-decoration: none;
            }
            
            .nav-settings.active {
                background: #ffaa44;
                border-color: #ffaa44;
            }
            
            .nav-settings:hover {
                background: #444;
                border-color: #ffaa44;
            }
            
            /* Settings Modal Styles */
            .sorceress-modal {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0, 0, 0, 0.85);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 20000;
            }
            
            .sorceress-modal-content {
                background: #1a1a1a;
                border: 2px solid #444;
                border-radius: 10px;
                min-width: 450px;
                max-width: 550px;
                box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
            }
            
            .modal-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 15px 20px;
                border-bottom: 1px solid #333;
            }
            
            .modal-header h2 {
                margin: 0;
                color: #fff;
                font-size: 18px;
                font-family: 'Courier New', monospace;
            }
            
            .modal-close {
                background: none;
                border: none;
                color: #888;
                font-size: 24px;
                cursor: pointer;
                padding: 0 5px;
            }
            
            .modal-close:hover {
                color: #ff4444;
            }
            
            .modal-body {
                padding: 20px;
            }
            
            .setting-group {
                margin-bottom: 20px;
            }
            
            .setting-group label {
                display: flex;
                justify-content: space-between;
                align-items: center;
                color: #aaa;
                margin-bottom: 8px;
                font-size: 13px;
            }
            
            .api-link {
                color: #4488ff;
                text-decoration: none;
                font-size: 11px;
            }
            
            .api-link:hover {
                text-decoration: underline;
            }
            
            .api-key-input-wrapper {
                display: flex;
                gap: 8px;
            }
            
            .api-key-input-wrapper input {
                flex: 1;
                background: #222;
                border: 1px solid #444;
                color: #fff;
                padding: 10px 12px;
                border-radius: 5px;
                font-family: 'Courier New', monospace;
                font-size: 13px;
            }
            
            .api-key-input-wrapper input:focus {
                outline: none;
                border-color: #44ff44;
            }
            
            .toggle-visibility {
                background: #333;
                border: 1px solid #444;
                color: #fff;
                padding: 10px;
                border-radius: 5px;
                cursor: pointer;
            }
            
            .toggle-visibility:hover {
                background: #444;
            }
            
            .setting-hint {
                color: #666;
                font-size: 11px;
                margin-top: 6px;
                margin-bottom: 10px;
            }
            
            .api-key-status {
                padding: 8px 12px;
                border-radius: 5px;
                font-size: 12px;
                margin-top: 10px;
            }
            
            .api-key-status.success {
                background: rgba(68, 255, 68, 0.1);
                color: #44ff44;
                border: 1px solid rgba(68, 255, 68, 0.3);
            }
            
            .api-key-status.warning {
                background: rgba(255, 170, 68, 0.1);
                color: #ffaa44;
                border: 1px solid rgba(255, 170, 68, 0.3);
            }
            
            .api-key-status.error {
                background: rgba(255, 68, 68, 0.1);
                color: #ff4444;
                border: 1px solid rgba(255, 68, 68, 0.3);
            }
            
            .api-key-status.info {
                background: rgba(68, 136, 255, 0.1);
                color: #4488ff;
                border: 1px solid rgba(68, 136, 255, 0.3);
            }
            
            .setting-actions {
                display: flex;
                gap: 10px;
                margin-top: 20px;
            }
            
            .btn-save {
                flex: 1;
                background: #44ff44;
                color: #000;
                border: none;
                padding: 12px;
                border-radius: 5px;
                font-weight: bold;
                cursor: pointer;
                font-size: 13px;
            }
            
            .btn-save:hover {
                background: #55ff55;
            }
            
            .btn-clear {
                background: #333;
                color: #888;
                border: 1px solid #444;
                padding: 12px 20px;
                border-radius: 5px;
                cursor: pointer;
                font-size: 13px;
            }
            
            .btn-clear:hover {
                background: #444;
                color: #ff4444;
                border-color: #ff4444;
            }
            
            .nav-logo {
                display: flex;
                align-items: center;
                justify-content: center;
                text-decoration: none;
                margin-right: 12px;
                padding: 4px 8px;
                border-radius: 6px;
                background: rgba(255, 68, 255, 0.1);
                border: 1px solid rgba(255, 68, 255, 0.2);
                transition: all 0.2s;
            }
            
            .nav-logo-img {
                height: 32px;
                width: auto;
            }
            
            .nav-logo:hover {
                transform: scale(1.05);
                background: rgba(255, 68, 255, 0.2);
                border-color: rgba(255, 68, 255, 0.4);
            }
            
            .nav-logo.active {
                background: rgba(255, 68, 255, 0.15);
                border-color: rgba(255, 68, 255, 0.5);
            }
            
            .nav-logo.active .nav-logo-img {
                filter: drop-shadow(0 0 8px rgba(255, 68, 255, 0.6));
            }
            
            .nav-link {
                color: #4488ff;
                text-decoration: none;
                padding: 5px 10px;
                border-radius: 3px;
                background: #222;
                border: 1px solid #444;
            }
            
            .nav-link:hover {
                background: #333;
                color: #5599ff;
            }
            
            .nav-link.active {
                background: #44ff44;
                color: #000;
                font-weight: bold;
            }

            /* Category styling */
            .nav-link.nav-works {
                border-color: rgba(68, 255, 68, 0.35);
            }
            .nav-link.nav-works:hover {
                border-color: rgba(68, 255, 68, 0.7);
            }

            .nav-link.nav-replicate {
                border-color: rgba(255, 68, 255, 0.35);
            }
            .nav-link.nav-replicate:hover {
                border-color: rgba(255, 68, 255, 0.7);
            }

            .nav-link.nav-server {
                border-color: rgba(255, 170, 68, 0.35);
            }
            .nav-link.nav-server:hover {
                border-color: rgba(255, 170, 68, 0.75);
            }

            .nav-link.nav-extras {
                border-color: rgba(68, 136, 255, 0.35);
            }
            .nav-link.nav-extras:hover {
                border-color: rgba(68, 136, 255, 0.75);
            }

            /* Combined requirements (server + replicate) */
            .nav-link.nav-server.nav-replicate {
                box-shadow: inset 0 0 0 1px rgba(255, 170, 68, 0.25);
            }
            
            /* Adjust body padding for all pages */
            body {
                padding-top: 40px;
            }
            
            /* Nav Upgrade Button */
            .nav-upgrade-btn {
                background: linear-gradient(135deg, #6c5ce7, #a855f7);
                color: #fff;
                padding: 5px 14px;
                border-radius: 5px;
                font-size: 11px;
                font-weight: 600;
                text-decoration: none;
                transition: all 0.2s;
                white-space: nowrap;
            }
            
            .nav-upgrade-btn:hover {
                transform: translateY(-1px);
                box-shadow: 0 4px 12px rgba(108, 92, 231, 0.4);
                background: linear-gradient(135deg, #7c6cf7, #b865ff);
            }
            
            .nav-upgrade-btn.hidden {
                display: none;
            }
            
            /* User Menu Styles */
            .nav-user-menu {
                position: relative;
                padding-left: 10px;
                border-left: 1px solid #444;
                margin-left: 5px;
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .user-avatar-btn {
                width: 28px;
                height: 28px;
                border-radius: 50%;
                background: linear-gradient(135deg, #ff44ff, #44ffff);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 14px;
                font-weight: bold;
                color: #000;
                overflow: hidden;
                border: none;
                cursor: pointer;
                transition: transform 0.2s, box-shadow 0.2s;
            }
            
            .user-avatar-btn:hover {
                transform: scale(1.1);
                box-shadow: 0 0 10px rgba(255, 68, 255, 0.5);
            }
            
            .user-avatar-btn .avatar-img {
                width: 100%;
                height: 100%;
                object-fit: cover;
                border-radius: 50%;
            }
            
            .user-dropdown {
                position: absolute;
                top: 100%;
                right: 0;
                margin-top: 8px;
                background: #1a1a2e;
                border: 1px solid #444;
                border-radius: 8px;
                padding: 10px 0;
                min-width: 200px;
                box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
                opacity: 0;
                visibility: hidden;
                transform: translateY(-10px);
                transition: all 0.2s ease;
                z-index: 1000;
            }
            
            .user-dropdown.show {
                opacity: 1;
                visibility: visible;
                transform: translateY(0);
            }
            
            .dropdown-user-info {
                padding: 12px 18px;
                color: #fff;
                font-size: 13px;
                font-weight: 500;
                border-bottom: 1px solid #333;
                margin-bottom: 8px;
            }
            
            .dropdown-subscription {
                padding: 8px 18px;
                font-size: 12px;
                color: #888;
            }
            
            .dropdown-subscription.active {
                color: #00ff88;
            }
            
            .dropdown-upgrade {
                display: block;
                margin: 5px 8px;
                padding: 10px 12px;
                background: linear-gradient(135deg, #6c5ce7, #a855f7);
                color: white;
                font-size: 12px;
                text-align: center;
                text-decoration: none;
                border-radius: 6px;
                font-weight: 600;
                transition: all 0.2s;
            }
            
            .dropdown-upgrade:hover {
                transform: translateY(-1px);
                box-shadow: 0 4px 12px rgba(108, 92, 231, 0.4);
            }
            
            .dropdown-upgrade.hidden {
                display: none;
            }
            
            .dropdown-manage {
                display: block;
                margin: 5px 8px;
                padding: 8px 12px;
                background: rgba(255, 255, 255, 0.1);
                border-radius: 6px;
                color: #aaa;
                text-decoration: none;
                font-size: 11px;
                text-align: center;
                transition: all 0.2s;
            }
            
            .dropdown-manage:hover {
                background: rgba(255, 255, 255, 0.15);
                color: #fff;
            }
            
            .dropdown-manage.hidden {
                display: none;
            }

            .dropdown-divider.hidden {
                display: none;
            }

            .dropdown-link.hidden {
                display: none;
            }
            
            .dropdown-link {
                display: block;
                margin: 5px 8px;
                padding: 8px 12px;
                background: transparent;
                border-radius: 6px;
                color: #888;
                text-decoration: none;
                font-size: 11px;
                text-align: left;
                transition: all 0.2s;
            }
            
            .dropdown-link:hover {
                background: rgba(255, 255, 255, 0.1);
                color: #fff;
            }
            
            .dropdown-divider {
                height: 1px;
                background: #333;
                margin: 8px 0;
            }
            
            .dropdown-signout {
                display: block;
                width: calc(100% - 16px);
                margin: 0 8px;
                padding: 8px 12px;
                background: transparent;
                border: none;
                color: #ff6666;
                font-size: 12px;
                text-align: left;
                cursor: pointer;
                border-radius: 4px;
                transition: background 0.2s;
            }
            
            .dropdown-signout:hover {
                background: rgba(255, 68, 68, 0.2);
            }
            
            /* Sign In Button (when not logged in) */
            .nav-signin-btn {
                background: linear-gradient(135deg, #ff44ff, #aa44ff);
                border: none;
                color: #fff;
                padding: 6px 16px;
                border-radius: 5px;
                cursor: pointer;
                font-size: 12px;
                font-weight: 600;
                transition: all 0.2s;
            }
            
            .nav-signin-btn:hover {
                transform: translateY(-1px);
                box-shadow: 0 4px 12px rgba(255, 68, 255, 0.3);
            }
            
            /* Login Modal Styles */
            .sorceress-login-modal {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0, 0, 0, 0.85);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 50000;
                animation: fadeIn 0.2s ease;
            }
            
            @keyframes fadeIn {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            
            .login-modal-content {
                background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
                border: 2px solid rgba(255, 68, 255, 0.3);
                border-radius: 20px;
                padding: 40px;
                max-width: 380px;
                width: 90%;
                text-align: center;
                position: relative;
                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5), 0 0 40px rgba(255, 68, 255, 0.1);
                animation: slideUp 0.3s ease;
            }
            
            @keyframes slideUp {
                from { transform: translateY(20px); opacity: 0; }
                to { transform: translateY(0); opacity: 1; }
            }
            
            .login-modal-close {
                position: absolute;
                top: 15px;
                right: 20px;
                background: none;
                border: none;
                color: #666;
                font-size: 28px;
                cursor: pointer;
                transition: color 0.2s;
            }
            
            .login-modal-close:hover {
                color: #ff44ff;
            }
            
            .login-modal-icon {
                font-size: 48px;
                margin-bottom: 15px;
            }
            
            .login-modal-content h2 {
                color: #fff;
                font-size: 22px;
                margin-bottom: 10px;
                font-family: 'Quicksand', sans-serif;
            }
            
            .login-modal-content p {
                color: #888;
                font-size: 14px;
                margin-bottom: 25px;
            }
            
            .login-modal-buttons {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }
            
            .login-btn-google {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 10px;
                padding: 12px 20px;
                background: #fff;
                color: #333;
                border: none;
                border-radius: 8px;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.2s;
            }
            
            .login-btn-google:hover {
                transform: translateY(-2px);
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
            }
            
            .login-btn-email {
                padding: 12px 20px;
                background: transparent;
                color: #fff;
                border: 1px solid rgba(255, 255, 255, 0.2);
                border-radius: 8px;
                font-size: 14px;
                cursor: pointer;
                transition: all 0.2s;
            }
            
            .login-btn-email:hover {
                background: rgba(255, 255, 255, 0.05);
                border-color: #ff44ff;
            }
            
            .login-modal-footer {
                margin-top: 20px;
                font-size: 13px;
                color: #666;
            }
            
            .login-modal-footer a {
                color: #ff44ff;
                text-decoration: none;
            }
            
            .login-modal-footer a:hover {
                text-decoration: underline;
            }
        `;
        document.head.appendChild(style);
    }
};

// Auto-inject on page load - soft auth (allow browsing)
async function initSorceressNav() {
    const currentPath = window.location.pathname;
    const currentFile = currentPath.substring(currentPath.lastIndexOf('/') + 1) || 'index.html';
    
    // Don't inject nav on auth pages
    if (AUTH_PAGES.includes(currentFile)) {
        return;
    }
    
    // Inject navigation (always - no auth required to browse)
    SorceressNav.inject();
    
    // Check if logged in and update UI accordingly
    const loggedIn = await isAuthenticated();
    if (loggedIn) {
        SorceressNav.loadUserInfo();
        document.getElementById('nav-user-info')?.classList.add('logged-in');
        
        // Check if this is a fresh login (OAuth redirect) and user needs subscription
        // Only prompt on main pages, not billing/settings
        const noPromptPages = ['billing.html', 'settings.html', 'subscription-success.html'];
        if (!noPromptPages.includes(currentFile)) {
            await checkAndPromptSubscription();
        }
    } else {
        // Show sign in button instead of user info
        const userInfo = document.getElementById('nav-user-info');
        if (userInfo) {
            userInfo.innerHTML = `
                <button class="nav-signin-btn" onclick="goToLoginPage()">
                    Sign In
                </button>
            `;
        }
    }
}

// Check subscription and prompt if needed (for post-login flow)
async function checkAndPromptSubscription() {
    // Check if we should prompt for subscription (just logged in via OAuth)
    const urlParams = new URLSearchParams(window.location.search);
    const isOAuthReturn = window.location.hash.includes('access_token') || 
                          urlParams.has('code') ||
                          sessionStorage.getItem('sorceress_check_subscription');
    
    // Check if we've already shown the prompt in this session
    if (sessionStorage.getItem('sorceress_subscription_prompted')) {
        return;
    }
    
    if (typeof SorceressAuth !== 'undefined' && SorceressAuth.getSubscriptionStatus) {
        try {
            const status = await SorceressAuth.getSubscriptionStatus(true);
            
            if (!status.isActive) {
                // Mark that we've shown the prompt
                sessionStorage.setItem('sorceress_subscription_prompted', 'true');
                
                // Small delay to let the page load first
                setTimeout(() => {
                    showSubscriptionModal('access all features');
                }, 500);
            }
        } catch (error) {
            console.error('Error checking subscription for prompt:', error);
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSorceressNav);
} else {
    initSorceressNav();
}

