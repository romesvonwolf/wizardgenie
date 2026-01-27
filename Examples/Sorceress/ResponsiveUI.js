/**
 * ResponsiveUI - Universal Responsive Helper for Sorceress Games
 * 
 * Provides automatic screen size detection and responsive positioning
 * for all UI elements across mobile, tablet, and desktop devices.
 */

const ResponsiveUI = {
    // Device/Screen definitions with scale factors
    devices: {
        // iOS Phones
        'iphone-se': { width: 375, height: 667, category: 'phone', scale: 0.5 },
        'iphone-12': { width: 390, height: 844, category: 'phone', scale: 0.52 },
        'iphone-14-pro-max': { width: 430, height: 932, category: 'phone', scale: 0.58 },
        
        // iOS Tablets
        'ipad-mini': { width: 744, height: 1133, category: 'tablet', scale: 0.75 },
        'ipad-air': { width: 820, height: 1180, category: 'tablet', scale: 0.82 },
        'ipad-pro-11': { width: 834, height: 1194, category: 'tablet', scale: 0.84 },
        'ipad-pro-13': { width: 1024, height: 1366, category: 'tablet', scale: 0.95 },
        
        // Android Phones
        'android-small': { width: 360, height: 640, category: 'phone', scale: 0.48 },
        'android-medium': { width: 412, height: 915, category: 'phone', scale: 0.55 },
        'android-large': { width: 480, height: 1010, category: 'phone', scale: 0.64 },
        
        // Android Tablets
        'android-tablet-7': { width: 600, height: 960, category: 'tablet', scale: 0.70 },
        'android-tablet-10': { width: 800, height: 1280, category: 'tablet', scale: 0.80 },
        'android-tablet-12': { width: 1200, height: 1920, category: 'tablet', scale: 0.92 },
        
        // Desktop/Laptop
        'laptop': { width: 1366, height: 768, category: 'desktop', scale: 0.90 },
        'desktop-hd': { width: 1920, height: 1080, category: 'desktop', scale: 1.0 },
        'desktop-2k': { width: 2560, height: 1440, category: 'desktop', scale: 1.1 },
        'desktop-4k': { width: 3840, height: 2160, category: 'desktop', scale: 1.2 }
    },

    // Cache current device info
    currentDevice: null,
    currentScale: 1.0,
    baseWidth: 1920,  // Desktop HD as baseline
    baseHeight: 1080,

    /**
     * Initialize responsive system with current screen dimensions
     * Call this in your scene's create() method
     */
    init(sceneWidth, sceneHeight) {
        this.currentDevice = this.detectDevice(sceneWidth, sceneHeight);
        this.currentScale = this.currentDevice.scale;
        
        console.log(`📱 ResponsiveUI initialized:`, {
            device: this.currentDevice.name,
            size: `${sceneWidth}×${sceneHeight}`,
            scale: this.currentScale
        });
        
        return this;
    },

    /**
     * Detect device based on screen dimensions
     */
    detectDevice(width, height) {
        // Try to match exact device
        for (const [name, device] of Object.entries(this.devices)) {
            if (Math.abs(device.width - width) < 50 && Math.abs(device.height - height) < 50) {
                return { ...device, name };
            }
        }

        // Fallback: categorize by size
        if (width < 600) {
            return { width, height, category: 'phone', scale: 0.5, name: 'phone-custom' };
        } else if (width < 1000) {
            return { width, height, category: 'tablet', scale: 0.8, name: 'tablet-custom' };
        } else {
            return { width, height, category: 'desktop', scale: 1.0, name: 'desktop-custom' };
        }
    },

    /**
     * Scale a value based on current screen size
     * Usage: ResponsiveUI.scale(100) -> 50 on phone, 100 on desktop
     */
    scale(baseValue) {
        return Math.round(baseValue * this.currentScale);
    },

    /**
     * Positioning helpers
     */
    pos: {
        /**
         * Position from screen edge
         * @param {string} edge - 'left', 'right', 'top', 'bottom'
         * @param {number} offset - Distance from edge
         * @param {number} screenDimension - Camera width or height
         */
        fromEdge(edge, offset, screenDimension) {
            const scaledOffset = ResponsiveUI.scale(offset);
            
            switch(edge) {
                case 'left':
                case 'top':
                    return scaledOffset;
                case 'right':
                case 'bottom':
                    return screenDimension - scaledOffset;
                default:
                    return scaledOffset;
            }
        },

        /**
         * Position as percentage of screen
         * @param {number} percent - 0-100
         * @param {number} screenDimension - Camera width or height
         */
        percent(percent, screenDimension) {
            return Math.round(screenDimension * (percent / 100));
        },

        /**
         * Center with optional offset
         * @param {number} offset - Distance from center (can be negative)
         * @param {number} screenDimension - Camera width or height
         */
        center(offset, screenDimension) {
            const scaledOffset = ResponsiveUI.scale(offset);
            return Math.round(screenDimension / 2) + scaledOffset;
        },

        /**
         * Between two anchors (useful for spacing)
         * @param {number} percent - 0-100, position between start and end
         * @param {number} start - Start position
         * @param {number} end - End position
         */
        between(percent, start, end) {
            return Math.round(start + (end - start) * (percent / 100));
        }
    },

    /**
     * Font size helpers
     */
    fontSize(baseSize) {
        const scaled = this.scale(baseSize);
        // Minimum font size for readability
        return Math.max(scaled, 12);
    },

    /**
     * Spacing helpers for consistent layouts
     */
    spacing: {
        tiny: () => ResponsiveUI.scale(4),
        small: () => ResponsiveUI.scale(8),
        medium: () => ResponsiveUI.scale(16),
        large: () => ResponsiveUI.scale(24),
        xlarge: () => ResponsiveUI.scale(32),
        xxlarge: () => ResponsiveUI.scale(48)
    },

    /**
     * Grid system helpers
     */
    grid: {
        /**
         * Calculate grid cell size that fits the screen
         * @param {number} cols - Number of columns
         * @param {number} rows - Number of rows
         * @param {number} screenWidth - Camera width
         * @param {number} screenHeight - Camera height
         * @param {number} padding - Padding around grid
         */
        cellSize(cols, rows, screenWidth, screenHeight, padding = 0) {
            const scaledPadding = ResponsiveUI.scale(padding);
            const availableWidth = screenWidth - (scaledPadding * 2);
            const availableHeight = screenHeight - (scaledPadding * 2);
            
            const cellWidth = Math.floor(availableWidth / cols);
            const cellHeight = Math.floor(availableHeight / rows);
            
            // Use smaller dimension to ensure grid fits
            return Math.min(cellWidth, cellHeight);
        },

        /**
         * Calculate grid offset to center it on screen
         */
        centerOffset(gridSize, cellSize, screenDimension) {
            const totalGridSize = gridSize * cellSize;
            return Math.round((screenDimension - totalGridSize) / 2);
        }
    },

    /**
     * Utility: Get responsive config object for common UI patterns
     */
    getConfig(pattern, scene) {
        const width = scene.cameras.main.width;
        const height = scene.cameras.main.height;

        const patterns = {
            // Common UI element positions
            'score-top-left': {
                x: this.pos.fromEdge('left', 20, width),
                y: this.pos.fromEdge('top', 20, height),
                fontSize: this.fontSize(32)
            },
            'score-top-right': {
                x: this.pos.fromEdge('right', 20, width),
                y: this.pos.fromEdge('top', 20, height),
                fontSize: this.fontSize(32)
            },
            'title-center': {
                x: this.pos.center(0, width),
                y: this.pos.fromEdge('top', 100, height),
                fontSize: this.fontSize(64)
            },
            'button-center': {
                x: this.pos.center(0, width),
                y: this.pos.center(0, height),
                fontSize: this.fontSize(32)
            },
            'footer-center': {
                x: this.pos.center(0, width),
                y: this.pos.fromEdge('bottom', 50, height),
                fontSize: this.fontSize(24)
            }
        };

        return patterns[pattern] || null;
    },

    /**
     * Debug: Show device info on screen
     */
    showDebugInfo(scene) {
        const width = scene.cameras.main.width;
        const height = scene.cameras.main.height;
        
        const debugText = scene.add.text(10, height - 60, '', {
            fontSize: '14px',
            color: '#00ff00',
            backgroundColor: '#000000',
            padding: { x: 10, y: 5 }
        });

        debugText.setText([
            `Device: ${this.currentDevice.name}`,
            `Size: ${width}×${height}`,
            `Scale: ${this.currentScale.toFixed(2)}x`
        ]);

        debugText.setDepth(10000);
        return debugText;
    }
};

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ResponsiveUI;
}

