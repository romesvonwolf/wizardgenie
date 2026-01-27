/* SORCERESS_SFX_START
{
  "cast": "fireball_woosh.wav",
  "channel": null,
  "impact": "fireball_impact.wav",
  "charge": "spells/fireball_channeling.mp3"
}
SORCERESS_SFX_END */
// Charged Fireball Effect - Hold to charge, release to cast
// 🔊 SFX Usage: Call playSFX('cast'), playSFX('charge'), playSFX('impact') at appropriate times
const effect = {
  name: 'Fireball (Charged)',
  type: 'charged-projectile',
  baseDamage: 35,
  maxCharge: 3.0, // 3x multiplier at full charge
  chargeTime: 2000, // 2 seconds to full charge
  castRate: 350, // 50% faster cooldown
  manaCost: 25, // Base mana cost
  manaPerSecond: 15, // Mana drain while charging
  chargeSFXDelay: 333, // Wait 333ms before charge sound loops
  
  charging: false,
  chargeStart: 0,
  chargeLevel: 0,
  chargeParticles: [],
  
  // Start charging
  startCharge() {
    this.charging = true;
    this.chargeStart = Date.now();
    this.chargeLevel = 0;
    console.log('🔥 Charging fireball...');
    
    // 🔊 Play charging SFX
    if (typeof playSFX !== 'undefined') playSFX('charge');
  },
  
  // Update charge (called every frame while holding)
  updateCharge() {
    if (!this.charging) return;
    
    const elapsed = Date.now() - this.chargeStart;
    this.chargeLevel = Math.min(elapsed / this.chargeTime, 1); // 0 to 1
    
    // 🔊 Keep checking charge SFX (will start after delay)
    if (typeof playSFX !== 'undefined') playSFX('charge');
    
    const playerX = scene.playerX;
    const playerY = scene.playerY;
    
    // Visual charging effect
    if (Math.random() < 0.3) {
      const chargeMultiplier = 1 + (this.chargeLevel * 2); // 1x to 3x
      
      // Swirling embers
      const angle = Math.random() * Math.PI * 2;
      const distance = 20 + Math.random() * 30;
      const startX = playerX + Math.cos(angle) * distance;
      const startY = playerY + Math.sin(angle) * distance;
      
      particles(startX, startY, {
        count: 1,
        colors: ['#ff8800', '#ff4400', '#ff0000'],
        speed: [10, 20],
        angle: [0, 360],
        size: [2 * chargeMultiplier, 4 * chargeMultiplier],
        life: 600
      });
      
      // Growing fireball at player
      if (this.chargeLevel > 0.2) {
        const fireballSize = 8 + (this.chargeLevel * 20);
        const glow = scene.add.circle(playerX, playerY, fireballSize, 0xff4400, 0.6);
        scene.tweens.add({
          targets: glow,
          alpha: 0,
          scale: 1.3,
          duration: 200,
          onComplete: () => glow.destroy()
        });
      }
    }
  },
  
  // Release and cast the charged fireball
  cast(targetX, targetY) {
    if (!this.charging) {
      // Quick tap - instant fireball with no charge
      this.chargeLevel = 0;
    }
    
    this.charging = false;
    
    // 🔊 Stop charging SFX and play casting SFX
    if (typeof stopChargingSFX !== 'undefined') stopChargingSFX();
    if (typeof playSFX !== 'undefined') playSFX('cast');
    
    const playerX = scene.playerX;
    const playerY = scene.playerY;
    const chargeMultiplier = 1 + (this.chargeLevel * (this.maxCharge - 1)); // 1x to 3x
    
    console.log(`🔥 Releasing fireball at ${(chargeMultiplier * 100).toFixed(0)}% power!`);
    
    // Larger cast burst for charged shots
    particles(playerX, playerY, {
      count: Math.floor(15 * chargeMultiplier),
      colors: ['#ff8800', '#ff4400'],
      speed: [60 * chargeMultiplier, 100 * chargeMultiplier],
      angle: [0, 360],
      size: [4 * chargeMultiplier, 7 * chargeMultiplier],
      life: 400
    });
    
    // Create charged projectile
    const dx = targetX - playerX;
    const dy = targetY - playerY;
    const angle = Math.atan2(dy, dx);
    
    const projectile = {
      x: playerX,
      y: playerY,
      // Bigger = slower (inverse relationship)
      vx: Math.cos(angle) * (10 / chargeMultiplier),
      vy: Math.sin(angle) * (10 / chargeMultiplier),
      sprite: scene.add.circle(playerX, playerY, 10 * chargeMultiplier, 0xff4400),
      life: 0,
      chargeLevel: chargeMultiplier,
      
      // Trail effect (scaled by charge)
      trail() {
        particles(this.x, this.y, {
          count: Math.floor(8 * this.chargeLevel),
          colors: ['#ff4400', '#ff8800', '#ffaa00'],
          speed: [20 * this.chargeLevel, 50 * this.chargeLevel],
          angle: [0, 360],
          size: [3 * this.chargeLevel, 6 * this.chargeLevel],
          life: 800
        });
      },
      
      // Impact explosion (scaled by charge)
      impact(x, y, hitDummy) {
        // 🔊 Play impact SFX
        if (typeof playSFX !== 'undefined') playSFX('impact');
        
        const charge = this.chargeLevel;
        
        // Shockwave ring (size based on charge)
        const maxRadius = 120 * charge;
        const shockwave = scene.add.circle(x, y, 10, 0xff8800, 0.8);
        scene.tweens.add({
          targets: shockwave,
          radius: maxRadius,
          alpha: 0,
          duration: 400 / charge,
          ease: 'Power2',
          onComplete: () => shockwave.destroy()
        });
        
        // Secondary shockwave
        const shockwave2 = scene.add.circle(x, y, 5, 0xffff00, 0.6);
        scene.tweens.add({
          targets: shockwave2,
          radius: maxRadius * 0.8,
          alpha: 0,
          duration: 350 / charge,
          delay: 50,
          ease: 'Power2',
          onComplete: () => shockwave2.destroy()
        });
        
        // Center explosion burst (scaled by charge)
        particles(x, y, {
          count: Math.floor(40 * charge),
          colors: ['#ff4444', '#ff8844', '#ffcc44'],
          speed: [80 * charge, 150 * charge],
          angle: [0, 360],
          size: [4 * charge, 8 * charge],
          life: 500
        });
        
        // Embers
        particles(x, y, {
          count: Math.floor(25 * charge),
          colors: ['#ff6600', '#ff8800'],
          speed: [50 * charge, 100 * charge],
          angle: [0, 360],
          size: [2 * charge, 5 * charge],
          life: 1000
        });
        
        // Smoke
        particles(x, y, {
          count: Math.floor(15 * charge),
          colors: ['#666666', '#888888'],
          speed: [30 * charge, 60 * charge],
          angle: [0, 360],
          size: [4 * charge, 7 * charge],
          life: 1200
        });
        
        // AOE DAMAGE - radius scales with charge
        const aoeRadius = maxRadius;
        const baseDamage = effect.baseDamage * charge;
        const knockbackForce = 15 * charge;
        
        if (scene && scene.dummies) {
          scene.dummies.forEach(dummy => {
            const dist = Phaser.Math.Distance.Between(x, y, dummy.x, dummy.y);
            
            if (dist < aoeRadius) {
              // Steep damage falloff
              const distancePercent = dist / aoeRadius;
              const falloff = 1 - (distancePercent * distancePercent * 0.8);
              const aoeDamage = Math.floor(baseDamage * falloff);
              
              scene.dealDamage(dummy, aoeDamage);
              
              // KNOCKBACK - tapers with distance
              const knockback = knockbackForce * falloff;
              const knockAngle = Math.atan2(dummy.y - y, dummy.x - x);
              
              if (scene.applyKnockback) {
                scene.applyKnockback(dummy, knockAngle, knockback);
              }
              
              // BURNING DOT - 2 seconds
              if (!dummy.burning) {
                dummy.burning = true;
                dummy.burnDamage = Math.floor(aoeDamage * 0.3); // 30% of hit as DOT
                dummy.burnStart = Date.now();
                dummy.burnDuration = 2000;
                
                console.log(`🔥 ${dummy.label?.text || 'Dummy'} is burning for ${dummy.burnDamage} damage over 2s`);
              }
              
              // Visual indicator
              const indicatorAlpha = 0.3 + (falloff * 0.4);
              const aoeIndicator = scene.add.circle(dummy.x, dummy.y, dummy.size + 5, 0xff8800, indicatorAlpha);
              scene.tweens.add({
                targets: aoeIndicator,
                alpha: 0,
                scale: 1.5,
                duration: 300,
                onComplete: () => aoeIndicator.destroy()
              });
            }
          });
        }
      }
    };
    
    // Manual projectile management
    if (!scene.customProjectiles) scene.customProjectiles = [];
    scene.customProjectiles.push(projectile);
  }
};

// Update custom projectiles (add this to scene update if needed)
setInterval(() => {
  if (!scene || !scene.customProjectiles) return;
  
  for (let i = scene.customProjectiles.length - 1; i >= 0; i--) {
    const proj = scene.customProjectiles[i];
    
    proj.x += proj.vx;
    proj.y += proj.vy;
    proj.sprite.setPosition(proj.x, proj.y);
    
    // Trail
    if (Math.random() < 0.4) {
      proj.trail();
    }
    
    // Check hit
    const dist = Phaser.Math.Distance.Between(proj.x, proj.y, scene.dummy.x, scene.dummy.y);
    if (dist < 45) {
      proj.impact(proj.x, proj.y);
      proj.sprite.destroy();
      scene.customProjectiles.splice(i, 1);
      scene.dummy.setFillStyle(0xffffff);
      setTimeout(() => scene.dummy.setFillStyle(0xff4444), 100);
      scene.cameras.main.shake(150, 0.01);
      continue;
    }
    
    proj.life++;
    if (proj.life > 200 || proj.x < -100 || proj.x > scene.scale.width + 100) {
      proj.sprite.destroy();
      scene.customProjectiles.splice(i, 1);
    }
  }
}, 16);

