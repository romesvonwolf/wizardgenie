# ImGen - AI Image Generation Tool Design Document

## Overview

ImGen is an AI image generation tool that allows users to generate images using multiple AI models simultaneously for comparison. It features a sidebar-based interface with model selection, aspect ratio controls, batch generation, and reference image support. Generated images are displayed in a gallery with search, filtering, favorites, and lightbox viewing.

---

## Architecture

### Layout Structure
- **Two-column grid layout**: 340px sidebar + flexible main content area
- **Sidebar (left)**: All generation controls
- **Main area (right)**: Gallery of generated images with header controls

### Core Dependencies
- `auth.js` - Authentication and subscription checking
- `shared-header.js` - Common navigation header
- Netlify Functions for Replicate API proxy (`/.netlify/functions/replicate`)
- Optional local server for image persistence (`http://localhost:8080`)

---

## Image Models

### Model Registry Structure

Each model is defined with the following properties:

```javascript
{
    id: string,              // Replicate model identifier (e.g., 'black-forest-labs/flux-2-pro')
    name: string,            // Display name
    family: string,          // Model family grouping
    cost: number,            // Cost per generation in USD
    quality: string,         // Quality descriptor
    aspectRatios: string[],  // Supported aspect ratios
    refImages: {             // Reference image support (optional)
        max: number,         // Maximum reference images
        param: string,       // API parameter name
        format: string,      // 'single', 'array', or 'single_or_array'
        transport: string    // 'data_url', 'url', or 'replicate_url'
    },
    params: {                // Model-specific parameters
        [paramKey]: {
            label: string,
            type: 'int' | 'float' | 'bool' | 'enum',
            default: any,
            min?: number,
            max?: number,
            step?: number,
            options?: string[],    // For enum type
            description?: string
        }
    },
    buildPayload: (prompt, aspect, params) => object  // Function to build API request
}
```

### Available Models

#### 1. Flux 2 Pro
```javascript
{
    id: 'black-forest-labs/flux-2-pro',
    name: 'Flux 2 Pro',
    family: 'Flux',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 8, param: 'input_images', format: 'array', transport: 'data_url' },
    params: {
        safety_tolerance: { label: 'Safety (1=strict, 5=off)', type: 'int', default: 5, min: 1, max: 5 },
        prompt_upsampling: { label: 'Prompt Upsampling', type: 'bool', default: false },
        output_quality: { label: 'Output Quality', type: 'int', default: 100, min: 1, max: 100 }
    }
}
```

#### 2. Flux 1.1 Pro
```javascript
{
    id: 'black-forest-labs/flux-1.1-pro',
    name: 'Flux 1.1 Pro',
    family: 'Flux',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 1, param: 'image_prompt', format: 'single' },
    params: {
        safety_tolerance: { label: 'Safety (1=strict, 6=off)', type: 'int', default: 6, min: 1, max: 6 },
        prompt_upsampling: { label: 'Prompt Upsampling', type: 'bool', default: false },
        output_quality: { label: 'Output Quality', type: 'int', default: 100, min: 1, max: 100 }
    }
}
```

#### 3. Seedream 4.5
```javascript
{
    id: 'bytedance/seedream-4.5',
    name: 'Seedream 4.5',
    family: 'Seedream',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 14, param: 'image_input', format: 'array' },
    params: {
        guidance_scale: { label: 'Guidance', type: 'float', default: 5.0, min: 1.0, max: 10.0, step: 0.5 },
        num_inference_steps: { label: 'Steps', type: 'int', default: 25, min: 1, max: 50 },
        size: { label: 'Size', type: 'enum', default: '2K', options: ['2K', '4K'] }
    }
}
```

#### 4. Seedream 4
```javascript
{
    id: 'bytedance/seedream-4',
    name: 'Seedream 4',
    family: 'Seedream',
    cost: 0.03,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 10, param: 'image_input', format: 'array' },
    params: {
        guidance_scale: { label: 'Guidance', type: 'float', default: 5.0, min: 1.0, max: 10.0, step: 0.5 },
        num_inference_steps: { label: 'Steps', type: 'int', default: 25, min: 1, max: 50 },
        size: { label: 'Size', type: 'enum', default: '4K', options: ['1K', '2K', '4K'] }
    }
}
```

#### 5. Nano Banana
```javascript
{
    id: 'google/nano-banana',
    name: 'Nano Banana',
    family: 'Nano Banana',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 3, param: 'image_input', format: 'array' },
    params: {
        disable_safety_checker: { label: 'Disable Safety', type: 'bool', default: false }
    }
}
```

#### 6. Nano Banana Pro
```javascript
{
    id: 'google/nano-banana-pro',
    name: 'Nano Banana Pro',
    family: 'Nano Banana',
    cost: 0.15,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 14, param: 'image_input', format: 'array' },
    params: {
        resolution: { label: 'Resolution', type: 'enum', default: '2K', options: ['1K', '2K', '4K'] },
        safety_filter_level: { label: 'Safety Filter', type: 'enum', default: 'block_only_high', 
            options: ['block_low_and_above', 'block_medium_and_above', 'block_only_high', 'block_none'] }
    }
}
```

#### 7. GPT Image 1.5
```javascript
{
    id: 'openai/gpt-image-1.5',
    name: 'GPT Image 1.5',
    family: 'OpenAI',
    cost: 0.05,
    aspectRatios: ['1:1', '3:2', '2:3'],  // LIMITED aspect ratios!
    refImages: { max: 4, param: 'input_images', format: 'array', transport: 'data_url' },
    params: {
        quality: { label: 'Quality', type: 'enum', default: 'low', options: ['low', 'medium', 'high', 'auto'] },
        input_fidelity: { label: 'Input Fidelity', type: 'enum', default: 'high', options: ['low', 'high'] },
        background: { label: 'Background', type: 'enum', default: 'auto', options: ['auto', 'transparent', 'opaque'] },
        moderation: { label: 'Moderation', type: 'enum', default: 'low', options: ['auto', 'low'] }
    }
}
```

### Model Display Order
Models are displayed in this specific order (grouped by family):
```javascript
const MODEL_ORDER = [
    'flux-2-pro',
    'flux-1.1-pro',
    'seedream-4.5',
    'seedream-4',
    'nano-banana',
    'nano-banana-pro',
    'gpt-image-1.5'
];
```

---

## Aspect Ratios

### Available Ratios
```javascript
const ASPECT_RATIOS = {
    '16:9': { dims: '1344×1024', standard: true },
    '1:1':  { dims: '1024×1024', standard: true },
    '9:16': { dims: '1024×1344', standard: true },
    '21:9': { dims: '1536×1024', standard: true },
    '4:3':  { dims: '1152×1024', standard: true },
    '3:2':  { dims: '1152×768', standard: false },   // GPT Image only
    '2:3':  { dims: '768×1152', standard: false }    // GPT Image only
};
```

### Compatibility Logic
- Standard ratios (16:9, 1:1, 9:16, 21:9, 4:3) supported by most models
- GPT Image 1.5 only supports 1:1, 3:2, 2:3
- When selecting models, incompatible aspect ratios are visually marked and disabled
- When selecting aspect ratio, incompatible models show a prompt to switch ratios

---

## Multi-Model Selection

### Selection Behavior
- Users can select **multiple models simultaneously** using checkboxes
- Each model has an expandable panel for model-specific parameters
- Cost estimate updates in real-time based on: `(selected models × batch size × cost per model)`

### Compatibility Checks
When selecting a model:
1. Check if current aspect ratio is supported by the model
2. If not compatible, offer to switch to a compatible ratio
3. If user declines, selection is cancelled

---

## Batch Size

### Options
- 1, 2, 3, or 4 images per model
- Displayed as buttons: `[1] [2] [3] [4]`
- Total images generated = `batch size × number of selected models`

---

## Reference Images

### Upload Methods
1. Click the `+` button to open file picker
2. Drag and drop files onto the reference area
3. Drag generated images from the gallery to the reference area

### Processing Pipeline
1. Read file as DataURL
2. Resize to max 768px dimension (preserving aspect ratio)
3. Compress to JPEG with quality 0.85, reducing until under 200KB
4. If still too large, reduce to 512px max dimension at 0.7 quality

### Reference Image Configuration Per Model

| Model | Max Refs | Parameter | Format | Transport |
|-------|----------|-----------|--------|-----------|
| Flux 2 Pro | 8 | input_images | array | data_url |
| Flux 1.1 Pro | 1 | image_prompt | single | data_url |
| Seedream 4.5 | 14 | image_input | array | data_url |
| Seedream 4 | 10 | image_input | array | data_url |
| Nano Banana | 3 | image_input | array | data_url |
| Nano Banana Pro | 14 | image_input | array | data_url |
| GPT Image 1.5 | 4 | input_images | array | data_url |

### Reference Image State
```javascript
let referenceImages = []; // Array of {file, dataUrl, hostedUrl, replicateUrl}
```

### Transport Types
- `data_url`: Send base64 data URL directly in payload
- `url`: Requires hosted URL (local server upload)
- `replicate_url`: Requires Replicate Files API upload

---

## Prompt Input

### Features
- Textarea in the sidebar
- Minimum height: 80px, resizable
- Character input not limited
- Placeholder: "Describe the image you want to generate..."

---

## Cost Estimation

### Display
- Shows real-time cost estimate
- Format: `$X.XX`
- Calculation: `sum of (model.cost × batchSize) for each selected model`

---

## Generation Flow

### 1. Validation
- Prompt required
- At least one model required
- API key required (opens settings if missing)
- Subscription required (shows upgrade prompt if not subscribed)
- Aspect ratio compatibility verified for all selected models

### 2. Placeholder Creation
- Create placeholder cards in gallery immediately for each pending generation
- Shows spinning loader with model name
- Aspect ratio determines placeholder dimensions

### 3. Concurrent Processing
- Maximum 3 concurrent generations
- 500ms delay between starting new tasks (rate limit protection)
- Each task independently calls Replicate API

### 4. API Flow (Replicate)
```javascript
// Step 1: Create prediction
POST /.netlify/functions/replicate
{
    action: 'create',
    apiKey: string,
    model: string,  // e.g., 'black-forest-labs/flux-2-pro'
    input: {
        prompt: string,
        aspect_ratio: string,
        // ... model-specific params
        // ... reference images if applicable
    }
}

// Step 2: Poll for result
POST /.netlify/functions/replicate
{
    action: 'poll',
    apiKey: string,
    pollUrl: string  // From prediction.urls.get
}
```

### 5. Polling
- Poll every 1 second
- Maximum 120 attempts (2 minutes timeout)
- On success: Replace placeholder with actual image
- On failure: Show error state in placeholder

### 6. Image Saving
- On successful generation, save to local server
- Save both image and metadata (prompt, model, aspect ratio, timestamp, reference images used)

---

## Gallery

### Layout
- CSS Grid: `grid-template-columns: repeat(auto-fill, minmax(280px, 1fr))`
- Gap: 20px
- Scrollable container

### Gallery Item Structure
```html
<div class="gallery-item" data-id="...">
    <div class="gallery-image-wrapper">
        <img class="gallery-image" src="..." draggable="true">
        <button class="quick-favorite">⭐</button>
        <button class="quick-delete">×</button>
        <div class="model-badge">Model Name</div>
    </div>
    <div class="gallery-info">
        <div class="gallery-prompt">...</div>
        <div class="gallery-meta">Aspect Ratio</div>
        <div class="gallery-actions">
            <button class="favorite-btn">⭐</button>
            <button>📥</button>  <!-- Download -->
            <button>📋</button>  <!-- Copy Prompt -->
            <button>🔄</button>  <!-- Reuse Prompt -->
            <button class="delete-btn">🗑️</button>
        </div>
    </div>
</div>
```

### Image Data Structure
```javascript
{
    id: string | number,
    modelKey: string,
    modelName: string,
    prompt: string,
    aspectRatio: string,
    imageUrl: string,       // Blob URL for display
    originalUrl: string,    // Original server URL
    timestamp: string,
    isLocal: boolean,
    savedFilename?: string,
    refImages?: string[]    // Reference image paths used
}
```

### Lazy Loading
- Load 20 images per batch
- Load more when scrolling near bottom (within 200px)
- State tracking: `loadedImageCount`, `allSavedImages`, `isLoadingMore`

### Drag and Drop
- Gallery images are draggable
- Can be dropped into reference image area
- Uses custom data transfer: `application/x-sorceress-image-id`

---

## Search and Filtering

### Search Box
- Searches prompt text and model name
- Case-insensitive
- Real-time filtering on input

### Filter Tabs
- **All**: Shows all images
- **Favorites**: Shows only favorited images

### Favorites
- Toggle favorite status with ⭐ button
- Stored in localStorage: `sorceress_imgen_favorites`
- Persists as Set of image IDs

---

## Lightbox

### Features
- Click any gallery image to open fullscreen view
- Shows large image, model name, aspect ratio, and full prompt
- Actions:
  - **Use This Prompt**: Copies prompt to input, loads reference images if available
  - **Copy Prompt**: Copies to clipboard
  - **Download Image**: Downloads the image
- Close via × button, clicking backdrop, or Escape key

---

## Persistence

### LocalStorage Keys
- `sorceress_imgen_prefs`: Model selections, aspect ratio, batch size, model parameters
- `sorceress_imgen_favorites`: Set of favorited image IDs
- `sorceress_server_url`: Local server URL (default: `http://localhost:8080`)

### Local Server Endpoints
```
GET  /api/prefs/imgen.json      - Load preferences
POST /api/save-prefs            - Save preferences
POST /api/save-file             - Save image with metadata
POST /api/delete-file           - Delete image
GET  /api/list/images           - List saved images
```

### Preference Structure
```javascript
{
    selectedModels: string[],    // Array of model keys
    selectedAspect: string,      // Current aspect ratio
    batchSize: number,           // 1-4
    modelParams: {               // Per-model parameter overrides
        [modelKey]: {
            [paramKey]: value
        }
    }
}
```

---

## Authentication

### Requirements
- User must be logged in to generate images
- Non-logged-in users see a video promo with sign-in CTA
- Subscription required for generation (checked via `requireSubscriptionForAction`)

### Non-Logged-In Experience
- Video promo shown in gallery area
- YouTube embed of product demo (starts at 4:14 - `?start=254`)
- Sign-in button links to login with redirect back to imgen
- Links to billing page for new users

### Authentication Dependencies

#### From `auth.js`:
```javascript
window.SorceressAuth = {
    loadSupabase,           // Load Supabase SDK dynamically
    getSession,             // Get current auth session
    getCurrentUser,         // Get current user object
    signInWithEmail,        // Email/password login
    signUpWithEmail,        // Email/password signup
    signInWithGoogle,       // OAuth with Google
    resetPassword,          // Send password reset email
    updatePassword,         // Update password after reset
    signOut,                // Logout user
    getUserProfile,         // Get user profile from database
    updateProfile,          // Update user profile
    onAuthStateChange,      // Listen for auth state changes
    requireAuth,            // Redirect to login if not authenticated
    getSubscriptionStatus,  // Check if user has active subscription
    hasActiveSubscription,  // Boolean check for subscription
    clearSubscriptionCache  // Clear cached subscription status
};
```

#### From `shared-header.js`:
```javascript
// Global functions
window.isAuthenticated();                    // Check if logged in (returns boolean)
window.requireAuthForAction(actionName);     // Show login modal if not logged in
window.requireSubscriptionForAction(action); // Show subscription modal if not subscribed
window.showLoginModal(actionName);           // Display login modal
window.showSubscriptionModal(actionName);    // Display subscription upgrade modal

// API Key Management
window.SorceressAPI = {
    STORAGE_KEY: 'sorceress_replicate_api_key',
    getApiKey(),        // Get stored Replicate API key
    setApiKey(key),     // Store API key
    clearApiKey(),      // Remove stored key
    hasApiKey(),        // Check if key exists
    isValidFormat(key)  // Validate key format (starts with 'r8_')
};

// Navigation
window.SorceressNav = {
    openSettings(),     // Open settings modal (for API key input)
    closeSettings(),
    // ... other nav methods
};
```

### Usage in ImGen
```javascript
// Check if user is logged in (for showing video promo vs gallery)
const loggedIn = await isAuthenticated();

// Before generating images
if (!await requireSubscriptionForAction('generate AI images')) {
    return; // Modal shown, user not subscribed
}

// Check API key before generation
if (!SorceressAPI.hasApiKey()) {
    SorceressNav.openSettings(); // Open settings to enter API key
    return;
}

// Get API key for Replicate calls
const apiKey = SorceressAPI.getApiKey();
```

---

## Visual Design

### Color Scheme
- Background: Dark gradient `#0a0a0a → #1a0a1a → #0a0a1a`
- Primary accent: Magenta `#ff44ff`
- Secondary accent: Green `#44ff44`
- Tertiary accent: Blue `#4488ff`
- Gold (favorites): `#ffc832`
- Error: Red `#ff4444`

### Typography
- Font family: `'Courier New', monospace`
- Section titles: 10px, uppercase, letter-spacing 1px

### Button Styles
- Generate button: Gradient `#ff44ff → #ff6688`, hover lifts with shadow
- Action buttons: Dark background `#222`, light border, subtle hover

### Model Cards
- Collapsible with expandable parameters panel
- Shows: name, cost (green), family, reference image count
- Selected state: Magenta border and tinted background
- Toggle button (▼) for parameters

### Animations
- Generate button pulse during generation
- Placeholder spinner rotation
- Hover transitions on all interactive elements

---

## Header Actions

### Gallery Header Buttons
- **📥 Download All**: Downloads all visible images with 300ms delay between
- **🗑️ Clear**: Clears gallery view (doesn't delete files from disk)
- **⚙️ Reset**: Resets all preferences to defaults

---

## Error Handling

### Generation Failures
- Placeholder shows ❌ icon with "Failed" text
- Remove button available to clear failed placeholder
- Console logs detailed error information

### Reference Image Failures
- Alert shown if upload to Replicate fails
- Image skipped if hosting fails

---

## API Integration Details

### Netlify Function: `replicate`

#### Create Action
Request:
```javascript
{
    action: 'create',
    apiKey: string,
    model: string,
    input: object
}
```

Response:
```javascript
{
    id: string,
    status: string,
    urls: {
        get: string  // Poll URL
    }
}
```

#### Poll Action
Request:
```javascript
{
    action: 'poll',
    apiKey: string,
    pollUrl: string
}
```

Response:
```javascript
{
    status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled',
    output: string | string[],  // Image URL(s) on success
    error?: string
}
```

#### Upload Action (for Replicate Files API)
Request:
```javascript
{
    action: 'upload',
    apiKey: string,
    fileData: string,    // Base64 data URL
    filename: string,
    contentType: string
}
```

Response:
```javascript
{
    id: string,
    urls: {
        get: string  // API endpoint (needs conversion to public URL)
    }
}
```

Public URL format: `https://replicate.delivery/pbxt/{id}`

---

## Backend: Netlify Function Implementation

### File: `netlify/functions/replicate.js`

This serverless function proxies all Replicate API calls to avoid CORS issues and keep API keys secure.

### Supported Actions

#### `create` - Create a new prediction
```javascript
// Request
{
    action: 'create',
    apiKey: string,
    model: string,      // e.g., 'black-forest-labs/flux-2-pro'
    input: {
        prompt: string,
        aspect_ratio: string,
        // ... model-specific parameters
    }
}

// Calls: POST https://api.replicate.com/v1/models/{model}/predictions
// Returns: Prediction object with id, status, urls.get
```

#### `poll` - Check prediction status
```javascript
// Request
{
    action: 'poll',
    apiKey: string,
    pollUrl: string     // From prediction.urls.get
}

// Calls: GET {pollUrl}
// Returns: Prediction with status, output (on success), error (on failure)
```

#### `upload` - Upload file to Replicate Files API
```javascript
// Request
{
    action: 'upload',
    apiKey: string,
    fileData: string,       // Base64 data URL
    filename: string,
    contentType: string     // e.g., 'image/jpeg'
}

// Calls: POST https://api.replicate.com/v1/files (multipart/form-data)
// Returns: { id: string, urls: { get: string } }
// Note: urls.get is an API endpoint, NOT a public URL
// Convert to public URL: https://replicate.delivery/pbxt/{id}
```

### Implementation Details
- Uses native Node.js `https` module (no external dependencies)
- Handles CORS preflight (OPTIONS) requests
- Large payload warning at 1MB (Netlify limit)
- Detailed logging of input parameters for debugging
- Converts base64 data URLs to binary buffers for file uploads

### Error Handling
- Invalid JSON: 400 with parse error details
- Missing API key: 400 "API key required"
- Missing model/input: 400 "Model and input required"
- Replicate API errors: Passes through with status code and details

---

## Key Functions Reference

### Generation
- `generateImages()` - Main entry point for generation
- `generateSingleImage(modelKey, prompt)` - Generate one image
- `pollPrediction(prediction, apiKey)` - Poll for completion

### Gallery
- `addImageToGallery(imageData)` - Add completed image
- `createGalleryItemHTML(imageData)` - Build gallery item HTML
- `replacePlaceholderWithImage(id, data)` - Swap placeholder for real image

### Reference Images
- `addReferenceImage()` - Open file picker
- `handleRefImageUpload(event)` - Process uploaded files
- `resizeImageForUpload(dataUrl, maxDim, maxSizeKB)` - Compress image
- `addReferenceImageFromUrl(url)` - Add ref from gallery drag

### Preferences
- `savePreferences()` - Save to localStorage + server
- `loadPreferences()` - Load from server then localStorage
- `syncUIWithState()` - Update all UI elements to match state

### Utilities
- `updateCostEstimate()` - Recalculate and display cost
- `updateAspectCompatibility()` - Mark incompatible aspect ratios
- `getMaxRefImages()` - Get max refs across selected models

---

## State Variables

```javascript
let selectedModels = new Set();      // Selected model keys
let selectedAspect = '1:1';          // Current aspect ratio
let batchSize = 1;                   // Images per model
let generatedImages = [];            // All images in gallery
let modelParams = {};                // Per-model parameter overrides
let referenceImages = [];            // Uploaded reference images
let activeGenerations = 0;           // Concurrent generation count
let favorites = new Set();           // Favorited image IDs
let currentFilter = 'all';           // 'all' or 'favorites'
let searchQuery = '';                // Current search text

// Lazy loading
let allSavedImages = [];             // All images from server
let loadedImageCount = 0;            // Images loaded into DOM
const IMAGES_PER_BATCH = 20;         // Lazy load batch size
let isLoadingMore = false;           // Loading lock
```

---

## Implementation Notes

### For Recreation
1. Models can be added/removed by updating `IMAGE_MODELS` and `MODEL_ORDER`
2. Each model's `buildPayload` function handles all model-specific API formatting
3. Reference image handling varies by model - check `refImages.param` and `transport`
4. The Netlify function proxies all Replicate API calls (handles CORS and API key security)
5. Local server is optional - gracefully degrades to localStorage only

### Performance Considerations
- Images converted to blob URLs to bypass mixed content issues
- Reference images compressed to ~200KB max
- Lazy loading prevents loading hundreds of images at once
- Concurrent generation limited to 3 with 500ms stagger

### Security
- API key stored via `SorceressAPI.getApiKey()` (implementation in auth.js)
- Subscription check before generation
- All API calls proxied through Netlify functions

