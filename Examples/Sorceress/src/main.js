import Phaser from 'phaser';
import GameScene from './scenes/GameScene.js';

class MousingtonGame extends Phaser.Game {
    constructor() {
        const config = {
            type: Phaser.AUTO,
            width: 1024,
            height: 768,
            parent: 'game-container',
            backgroundColor: '#000a1a',
            canvas: document.getElementById('game-canvas'),
            canvasStyle: 'border: none;',
            physics: {
                default: 'arcade',
                arcade: {
                    gravity: { x: 0, y: 0 },
                    debug: false,
                    fps: 60
                }
            },
            scene: [GameScene],
            scale: {
                mode: Phaser.Scale.FIT,
                autoCenter: Phaser.Scale.CENTER_BOTH,
                width: 1024,
                height: 768
            },
            zoom: 1,
            pixelArt: true,
            antialias: false,
            roundPixels: true,
            audio: {
                disableWebAudio: false
            },
            callbacks: {
                preBoot: () => {
                    window.game = this;
                }
            }
        };

        super(config);
        
        this.registry.set('score', 0);
        this.registry.set('lives', 3);
        this.registry.set('level', 1);
        this.registry.set('enemiesKilled', 0);
        
        // Hide loading screen
        const loading = document.querySelector('.loading');
        if (loading) {
            loading.style.display = 'none';
        }
    }
}

// Initialize game when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Mousington initializing...');
    new MousingtonGame();
    
    // Keyboard shortcuts for development
    window.addEventListener('keydown', (e) => {
        if (e.key === 'r' || e.key === 'R') {
            location.reload();
        }
    });
});

console.log('Mousington main.js loaded successfully!');
console.log('Controls: WASD to move, Mouse to aim/shoot, R to restart');

