/**
 * UI Designer Bridge
 * This script gets injected into game iframes to enable communication
 * between the game and the UI Designer tool.
 */

(function() {
    'use strict';

    console.log('🌉 UI Designer Bridge loaded');

    const UIBridge = {
        elements: [],
        scene: null,
        overlayGraphics: null,
        selectedElement: null,
        isDesignerMode: false,

        init() {
            // Check if we're in an iframe (designer mode)
            this.isDesignerMode = window.parent !== window;
            
            if (!this.isDesignerMode) {
                console.log('Not in designer mode, bridge inactive');
                return;
            }

            console.log('✅ Designer mode detected');
            
            // Listen for messages from parent
            window.addEventListener('message', (event) => {
                this.handleMessage(event);
            });

            // Hook into Phaser game
            this.hookIntoPhaser();
        },

        hookIntoPhaser() {
            // Wait for Phaser to be available
            const checkPhaser = setInterval(() => {
                if (typeof Phaser !== 'undefined' && window.game && window.game.scene) {
                    clearInterval(checkPhaser);
                    this.onPhaserReady();
                }
            }, 100);

            // Timeout after 10 seconds
            setTimeout(() => clearInterval(checkPhaser), 10000);
        },

        onPhaserReady() {
            console.log('🎮 Phaser game detected');
            
            // Get active scene
            const scenes = window.game.scene.getScenes(true);
            if (scenes.length > 0) {
                this.scene = scenes[0];
                console.log('📋 Active scene:', this.scene.scene.key);
                
                // Scan for UI elements
                setTimeout(() => {
                    this.scanElements();
                }, 1000);  // Wait for scene to fully initialize
            }
        },

        scanElements() {
            if (!this.scene) return;

            console.log('🔍 Scanning for UI elements...');
            this.elements = [];

            const scene = this.scene;

            // Scan all display objects
            const children = scene.children.list;
            
            children.forEach((child, index) => {
                const element = this.analyzeElement(child, index);
                if (element) {
                    this.elements.push(element);
                }
            });

            console.log(`✅ Found ${this.elements.length} UI elements`);

            // Send elements to parent (serialize to avoid DataCloneError)
            const serializedElements = this.elements.map(el => ({
                id: el.id,
                index: el.index,
                type: el.type,
                name: el.name,
                x: el.x,
                y: el.y,
                visible: el.visible,
                depth: el.depth,
                text: el.text,
                texture: el.texture,
                fontSize: el.fontSize,
                color: el.color
            }));
            
            this.sendMessage('ELEMENTS_DETECTED', serializedElements);

            // Create overlay for visual editing
            this.createOverlay();

            // Setup interaction handlers
            this.setupInteraction();
        },

        setupInteraction() {
            if (!this.scene) return;

            // Add click handler to canvas
            this.scene.input.on('pointerdown', (pointer) => {
                this.handlePointerDown(pointer);
            });

            this.scene.input.on('pointermove', (pointer) => {
                this.handlePointerMove(pointer);
            });

            this.scene.input.on('pointerup', (pointer) => {
                this.handlePointerUp(pointer);
            });

            console.log('🖱️ Interactive mode enabled');
        },

        handlePointerDown(pointer) {
            // Check if we clicked on any element
            const clickedElement = this.findElementAtPosition(pointer.worldX, pointer.worldY);
            
            if (clickedElement) {
                this.selectElement(clickedElement.id);
                this.isDragging = true;
                this.dragStartX = pointer.worldX;
                this.dragStartY = pointer.worldY;
                this.dragElementStartX = clickedElement.gameObject.x;
                this.dragElementStartY = clickedElement.gameObject.y;
                
                // Notify parent
                this.sendMessage('ELEMENT_CLICKED', { id: clickedElement.id });
            }
        },

        handlePointerMove(pointer) {
            if (this.isDragging && this.selectedElement) {
                const deltaX = pointer.worldX - this.dragStartX;
                const deltaY = pointer.worldY - this.dragStartY;
                
                const newX = Math.round(this.dragElementStartX + deltaX);
                const newY = Math.round(this.dragElementStartY + deltaY);
                
                this.updateElementPosition(this.selectedElement.id, newX, newY);
            }
        },

        handlePointerUp(pointer) {
            if (this.isDragging) {
                this.isDragging = false;
                console.log('🎯 Element dropped');
            }
        },

        findElementAtPosition(x, y) {
            // Find element whose bounds contain this position
            // Check in reverse order (top-most first)
            for (let i = this.elements.length - 1; i >= 0; i--) {
                const element = this.elements[i];
                if (!element.gameObject || !element.gameObject.visible) continue;

                const bounds = element.gameObject.getBounds();
                if (bounds && x >= bounds.x && x <= bounds.x + bounds.width &&
                    y >= bounds.y && y <= bounds.y + bounds.height) {
                    return element;
                }
            }
            return null;
        },

        analyzeElement(obj, index) {
            // Skip non-UI elements (like physics bodies, etc.)
            if (!obj || !obj.visible) return null;

            const element = {
                id: `element_${index}`,
                index: index,
                x: obj.x,
                y: obj.y,
                visible: obj.visible,
                depth: obj.depth || 0
            };

            // Determine element type
            if (obj.type === 'Text') {
                element.type = 'text';
                element.name = obj.text ? `Text: "${obj.text.substring(0, 30)}"` : 'Text';
                element.text = obj.text;
                element.fontSize = obj.style?.fontSize || '16px';
                element.color = obj.style?.color || '#ffffff';
                element.align = obj.style?.align || 'left';
            } else if (obj.type === 'Sprite') {
                element.type = 'sprite';
                element.name = `Sprite: ${obj.texture.key}`;
                element.texture = obj.texture.key;
                element.frame = obj.frame.name;
                element.scale = { x: obj.scaleX, y: obj.scaleY };
            } else if (obj.type === 'Image') {
                element.type = 'image';
                element.name = `Image: ${obj.texture.key}`;
                element.texture = obj.texture.key;
                element.scale = { x: obj.scaleX, y: obj.scaleY };
            } else if (obj.type === 'Graphics') {
                element.type = 'graphics';
                element.name = 'Graphics';
            } else if (obj.type === 'Container') {
                element.type = 'container';
                element.name = `Container (${obj.list?.length || 0} children)`;
                element.children = obj.list?.length || 0;
            } else {
                // Unknown type
                element.type = obj.type || 'unknown';
                element.name = `${element.type} #${index}`;
            }

            // Store reference to original object
            element.gameObject = obj;

            return element;
        },

        createOverlay() {
            if (!this.scene) return;

            // Create graphics for overlay
            if (!this.overlayGraphics) {
                this.overlayGraphics = this.scene.add.graphics();
                this.overlayGraphics.setDepth(99999);
            }

            this.drawOverlay();
        },

        drawOverlay() {
            if (!this.overlayGraphics) return;

            this.overlayGraphics.clear();

            // Draw bounding boxes for all elements
            this.elements.forEach(element => {
                if (!element.gameObject || !element.gameObject.visible) return;

                const obj = element.gameObject;
                const bounds = obj.getBounds ? obj.getBounds() : null;

                if (bounds) {
                    // Draw semi-transparent box
                    this.overlayGraphics.lineStyle(2, 0x00ffff, 0.5);
                    this.overlayGraphics.strokeRect(
                        bounds.x, 
                        bounds.y, 
                        bounds.width, 
                        bounds.height
                    );

                    // If selected, highlight
                    if (this.selectedElement && this.selectedElement.id === element.id) {
                        this.overlayGraphics.lineStyle(3, 0xff00ff, 1);
                        this.overlayGraphics.strokeRect(
                            bounds.x - 2,
                            bounds.y - 2,
                            bounds.width + 4,
                            bounds.height + 4
                        );

                        // Draw drag handles
                        this.drawDragHandles(bounds);
                    }
                }
            });
        },

        drawDragHandles(bounds) {
            // Draw corner handles for resizing/moving
            const handleSize = 10;
            const handles = [
                { x: bounds.x, y: bounds.y }, // Top-left
                { x: bounds.x + bounds.width, y: bounds.y }, // Top-right
                { x: bounds.x, y: bounds.y + bounds.height }, // Bottom-left
                { x: bounds.x + bounds.width, y: bounds.y + bounds.height } // Bottom-right
            ];

            handles.forEach(handle => {
                this.overlayGraphics.fillStyle(0xff00ff, 1);
                this.overlayGraphics.fillCircle(handle.x, handle.y, handleSize);
            });
        },

        selectElement(elementId) {
            const prevSelected = this.selectedElement;
            this.selectedElement = this.elements.find(el => el.id === elementId);
            
            if (this.selectedElement) {
                console.log('✅ Selected:', this.selectedElement.name);
                
                // Flash the element
                if (this.selectedElement.gameObject) {
                    const obj = this.selectedElement.gameObject;
                    const originalAlpha = obj.alpha;
                    
                    // Pulse animation
                    if (this.scene) {
                        this.scene.tweens.add({
                            targets: obj,
                            alpha: 0.3,
                            duration: 200,
                            yoyo: true,
                            repeat: 2,
                            onComplete: () => {
                                obj.alpha = originalAlpha;
                            }
                        });
                    }
                }
            }
            
            this.drawOverlay();
        },

        updateElementPosition(elementId, x, y) {
            const element = this.elements.find(el => el.id === elementId);
            if (!element || !element.gameObject) return;

            element.gameObject.setPosition(x, y);
            element.x = x;
            element.y = y;

            this.drawOverlay();
            
            // Notify parent
            this.sendMessage('ELEMENT_UPDATED', {
                id: elementId,
                x: x,
                y: y
            });
        },

        handleMessage(event) {
            const { type, data } = event.data;

            switch(type) {
                case 'SELECT_ELEMENT':
                    this.selectElement(data.id);
                    break;
                    
                case 'UPDATE_POSITION':
                    this.updateElementPosition(data.id, data.x, data.y);
                    break;

                case 'RESCAN_ELEMENTS':
                    this.scanElements();
                    break;

                case 'TOGGLE_OVERLAY':
                    if (this.overlayGraphics) {
                        this.overlayGraphics.visible = data.visible;
                    }
                    break;
            }
        },

        sendMessage(type, data) {
            if (!this.isDesignerMode) return;

            try {
                window.parent.postMessage({
                    type: type,
                    data: data
                }, '*');
            } catch (error) {
                console.warn('Failed to send message to parent:', error);
            }
        }
    };

    // Auto-initialize
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => UIBridge.init());
    } else {
        UIBridge.init();
    }

    // Expose globally for debugging
    window.UIBridge = UIBridge;
})();

