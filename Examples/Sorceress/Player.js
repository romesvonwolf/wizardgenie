// Player Character Class for Sorceress Engine
// Complete character with movement, animations, and basic abilities
// Can be used in any scene/page

class Player {
    constructor(scene, x, y, options = {}) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.speed = 3;
        
        // Options
        this.enableShooting = options.enableShooting !== false; // true by default
        this.shootOnRightClick = options.shootOnRightClick !== false; // true by default
        this.canShootCallback = options.canShootCallback || null; // Optional: check before shooting
        this.enableClickToMove = options.enableClickToMove !== false; // true by default
        
        // Sprite configuration - using sorceress sprites (idle + walk only)
        this.config = {
            idleSpritesheet: 'sprites/sorc_idle.png',
            walkSpritesheet: 'sprites/sorc_walk.png',
            frameWidth: 256,
            frameHeight: 256,
            scale: 0.4,
            idleFrames: { start: 0, end: 124 },
            walkFrames: { start: 0, end: 107 },
            idleFrameRate: 30,
            walkFrameRate: 30
        };
        
        // Combat
        this.projectiles = [];
        this.projectileSpeed = 8;
        this.projectileLifetime = 120; // frames at 60fps
        
        // Sprite reference (set after create)
        this.sprite = null;
        
        // Input handling (internal)
        this.inputHandler = null;
        
        // Click-to-move
        this.moveTarget = null;
        this.isMovingToTarget = false;
        this.moveClickHandler = null;
    }
    
    // Preload character assets (call in scene.preload())
    static preload(scene) {
        // Load sorceress idle spritesheet
        scene.load.spritesheet('player_idle', 'sprites/sorc_idle.png', {
            frameWidth: 256,
            frameHeight: 256
        });
        
        // Load sorceress walk spritesheet
        scene.load.spritesheet('player_walk', 'sprites/sorc_walk.png', {
            frameWidth: 256,
            frameHeight: 256
        });
        
        // Debug: Log when assets are loaded
        scene.load.on('complete', () => {
            console.log('🎨 Player assets loaded:', 
                scene.textures.exists('player_idle') ? '✅ idle' : '❌ idle',
                scene.textures.exists('player_walk') ? '✅ walk' : '❌ walk'
            );
        });
        
        console.log('🎨 Player.preload: Queueing player_idle, player_walk spritesheets');
    }
    
    // Create character sprite and animations (call in scene.create())
    create() {
        // Create idle animation from idle spritesheet
        if (!this.scene.anims.exists('idle')) {
            this.scene.anims.create({
                key: 'idle',
                frames: this.scene.anims.generateFrameNumbers('player_idle', this.config.idleFrames),
                frameRate: this.config.idleFrameRate,
                repeat: -1
            });
        }
        
        // Create walk animation from walk spritesheet
        if (!this.scene.anims.exists('walk')) {
            this.scene.anims.create({
                key: 'walk',
                frames: this.scene.anims.generateFrameNumbers('player_walk', this.config.walkFrames),
                frameRate: this.config.walkFrameRate,
                repeat: -1
            });
        }
        
        // Create sprite starting with idle
        this.sprite = this.scene.add.sprite(this.x, this.y, 'player_idle');
        this.sprite.setScale(this.config.scale);
        this.sprite.setOrigin(0.5, 0.5);
        this.sprite.play('idle');
        
        // Setup input handling if enabled
        if (this.enableShooting && this.shootOnRightClick) {
            this.setupInputHandling();
        }
        
        // Setup click-to-move if enabled
        if (this.enableClickToMove) {
            this.setupClickToMove();
        }
        
        return this;
    }
    
    // Setup click-to-move handling
    setupClickToMove() {
        this.moveClickHandler = (pointer) => {
            // Only respond to left-click (button 0)
            if (pointer.leftButtonDown()) {
                this.moveTarget = { x: pointer.x, y: pointer.y };
                this.isMovingToTarget = true;
            }
        };
        
        this.scene.input.on('pointerdown', this.moveClickHandler);
    }
    
    // Update click-to-move movement (call in scene update)
    updateClickToMove() {
        if (!this.isMovingToTarget || !this.moveTarget) return { vx: 0, vy: 0 };
        
        const dx = this.moveTarget.x - this.x;
        const dy = this.moveTarget.y - this.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Reached destination
        if (distance < 5) {
            this.isMovingToTarget = false;
            this.moveTarget = null;
            return { vx: 0, vy: 0 };
        }
        
        // Move towards target
        const vx = (dx / distance) * this.speed;
        const vy = (dy / distance) * this.speed;
        
        return { vx, vy };
    }
    
    // Cancel click-to-move (called when WASD is pressed)
    cancelClickToMove() {
        this.isMovingToTarget = false;
        this.moveTarget = null;
    }
    
    // Setup player's own input handling
    setupInputHandling() {
        this.inputHandler = (pointer) => {
            // Check for right mouse button (button 2)
            if (pointer.rightButtonDown() && this.enableShooting) {
                // Check if we should shoot (callback can prevent shooting)
                const shouldShoot = this.canShootCallback ? this.canShootCallback() : true;
                
                if (shouldShoot) {
                    console.log('💥 Player shooting at', pointer.x, pointer.y);
                    // Use world coordinates for accuracy
                    const targetX = pointer.worldX || pointer.x;
                    const targetY = pointer.worldY || pointer.y;
                    this.shoot(targetX, targetY);
                } else {
                    console.log('🚫 Player shooting blocked (spell system active)');
                }
            }
        };
        
        this.scene.input.on('pointerdown', this.inputHandler);
        console.log('✅ Player input handling enabled (right-click to shoot)');
    }
    
    // Disable player input handling (useful when page wants to handle it differently)
    disableInputHandling() {
        if (this.inputHandler) {
            this.scene.input.off('pointerdown', this.inputHandler);
            this.inputHandler = null;
        }
    }
    
    // Update position
    setPosition(x, y) {
        this.x = x;
        this.y = y;
        if (this.sprite) {
            this.sprite.setPosition(x, y);
        }
    }
    
    // Safely play an animation with texture switch
    safePlayAnim(textureKey, animKey) {
        if (!this.sprite || !this.sprite.anims) return;
        
        try {
            // Only switch if needed
            if (this.sprite.texture.key !== textureKey) {
                this.sprite.stop(); // Stop current animation first
                this.sprite.setTexture(textureKey);
            }
            
            // Only play if not already playing this animation
            if (this.sprite.anims.currentAnim?.key !== animKey) {
                this.sprite.play(animKey);
            }
        } catch (e) {
            console.warn('Animation error:', e);
        }
    }
    
    // Stub methods for casting (no-op, can be implemented later)
    startCasting() {
        // Casting animation removed for now
    }
    
    stopCasting() {
        // Casting animation removed for now
    }
    
    // Update animation based on movement (idle + walk only)
    updateAnimation(isMoving, velocityX) {
        if (!this.sprite || !this.sprite.anims) return;
        
        // Simple idle/walk switching
        if (isMoving) {
            this.safePlayAnim('player_walk', 'walk');
        } else {
            this.safePlayAnim('player_idle', 'idle');
        }
        
        // Flip sprite based on direction (sprite faces left by default, flip for right)
        if (velocityX > 0) {
            this.sprite.setFlipX(true);
        } else if (velocityX < 0) {
            this.sprite.setFlipX(false);
        }
    }
    
    // Basic attack - shoot projectile towards target
    shoot(targetX, targetY) {
        const dx = targetX - this.x;
        const dy = targetY - this.y;
        const angle = Math.atan2(dy, dx);
        
        const projectile = {
            sprite: this.scene.add.rectangle(this.x, this.y, 8, 8, 0xffff00),
            x: this.x,
            y: this.y,
            vx: Math.cos(angle) * this.projectileSpeed,
            vy: Math.sin(angle) * this.projectileSpeed,
            lifetime: 0,
            maxLifetime: this.projectileLifetime,
            damage: 1
        };
        
        this.projectiles.push(projectile);
        console.log('💥 Player shot projectile!');
        return projectile;
    }
    
    // Update all player projectiles
    updateProjectiles() {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const proj = this.projectiles[i];
            
            // Update position
            proj.x += proj.vx;
            proj.y += proj.vy;
            proj.sprite.setPosition(proj.x, proj.y);
            proj.lifetime++;
            
            // Remove if expired
            if (proj.lifetime >= proj.maxLifetime) {
                proj.sprite.destroy();
                this.projectiles.splice(i, 1);
            }
        }
    }
    
    // Check projectile collisions with targets
    checkProjectileCollisions(targets, onHit) {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const proj = this.projectiles[i];
            
            for (const target of targets) {
                // Simple distance check
                const dx = proj.x - target.x;
                const dy = proj.y - target.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                const hitRadius = target.size || target.radius || 20;
                if (distance < hitRadius) {
                    // Hit!
                    if (onHit) {
                        onHit(target, proj);
                    }
                    
                    // Remove projectile
                    proj.sprite.destroy();
                    this.projectiles.splice(i, 1);
                    break;
                }
            }
        }
    }
    
    // Update method - call every frame
    update() {
        this.updateProjectiles();
    }
    
    // Cleanup
    destroy() {
        this.disableInputHandling();
        if (this.moveClickHandler) {
            this.scene.input.off('pointerdown', this.moveClickHandler);
            this.moveClickHandler = null;
        }
        if (this.sprite) {
            this.sprite.destroy();
        }
        this.projectiles.forEach(proj => proj.sprite.destroy());
        this.projectiles = [];
    }
}

// Legacy helper for backward compatibility with old code
const MouseCharacter = {
    preload(scene) {
        Player.preload(scene);
    },
    create(scene, x, y) {
        const player = new Player(scene, x, y);
        return player.create().sprite;
    },
    updateAnimation(sprite, isMoving, velocityX) {
        if (!sprite || !sprite.anims) return;
        if (isMoving) {
            if (sprite.anims.currentAnim?.key !== 'walk') sprite.play('walk');
        } else {
            if (sprite.anims.currentAnim?.key !== 'idle') sprite.play('idle');
        }
        if (velocityX < 0) sprite.setFlipX(true);
        else if (velocityX > 0) sprite.setFlipX(false);
    }
};
