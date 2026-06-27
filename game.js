import sounds from './audio.js';
import { ParticleSystem } from './particles.js';

// Game constants
const GRID_SIZE = 20; // 20x20 grid

// State Variables
let gameMode = 'classic'; // classic, obstacles, timeattack
let difficulty = 'medium'; // easy, medium, hard
let theme = 'cyberpunk';
let score = 0;
let highScore = {
    classic: 0,
    obstacles: 0,
    timeattack: 0
};
let totalApplesEaten = 0;

let snake = [];
let direction = { x: 0, y: 0 };
let nextDirection = { x: 0, y: 0 };
let food = { x: 0, y: 0 };
let obstacles = [];
let activePowerup = null; // { type: 'slow'|'double'|'shield'|'shrink', durationLeft: ms, maxDuration: ms }
let powerupItem = null; // { x, y, type, color, pulses: float }

// Game Loop / Timing
let lastFrameTime = 0;
let gameInterval = 100; // ms per tick
let isPlaying = false;
let isPaused = false;
let gameTimerInterval = null;
let timeAttackSeconds = 60;

// Canvas setup
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const particles = new ParticleSystem();

// Cache UI Elements
const menuScreen = document.getElementById('menu-screen');
const gameScreen = document.getElementById('game-screen');
const hudScore = document.getElementById('hud-score');
const hudHighScore = document.getElementById('hud-high-score');
const hudMode = document.getElementById('hud-mode');
const hudTimerContainer = document.getElementById('hud-timer-container');
const hudTimer = document.getElementById('hud-timer');
const menuHighScore = document.getElementById('menu-high-score');
const menuTotalApples = document.getElementById('menu-total-apples');

const activePowerupBar = document.getElementById('active-powerup-bar');
const activePowerupText = document.getElementById('active-powerup-text');
const activePowerupTimer = document.getElementById('active-powerup-timer');

const pauseOverlay = document.getElementById('pause-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');
const finalScoreSpan = document.getElementById('final-score');
const newHighScoreMsg = document.getElementById('new-high-score-msg');

const startGameBtn = document.getElementById('start-game-btn');
const resumeBtn = document.getElementById('resume-btn');
const restartBtn = document.getElementById('restart-btn');
const exitBtn = document.getElementById('exit-btn');
const gameHomeBtn = document.getElementById('game-home-btn');
const gamePauseBtn = document.getElementById('game-pause-btn');
const gameMuteBtn = document.getElementById('game-mute-btn');

// Theme selector buttons
const themeCircles = document.querySelectorAll('.theme-circle');
// Mode & Difficulty selector buttons
const modeBtns = document.querySelectorAll('[data-mode]');
const diffBtns = document.querySelectorAll('[data-difficulty]');

// Load persistent stats
function loadStats() {
    try {
        const storedHighScores = localStorage.getItem('snake_high_scores');
        if (storedHighScores) {
            highScore = JSON.parse(storedHighScores);
        }
        totalApplesEaten = parseInt(localStorage.getItem('snake_total_apples') || '0', 10);
    } catch (e) {
        console.warn('Could not read from localStorage', e);
    }
    updateMenuStats();
}

function saveStats() {
    try {
        localStorage.setItem('snake_high_scores', JSON.stringify(highScore));
        localStorage.setItem('snake_total_apples', totalApplesEaten.toString());
    } catch (e) {
        console.warn('Could not write to localStorage', e);
    }
    updateMenuStats();
}

function updateMenuStats() {
    menuHighScore.textContent = highScore[gameMode] || 0;
    menuTotalApples.textContent = totalApplesEaten;
}

// Sound Mute Toggle UI
let soundEnabled = true;
function toggleMute() {
    soundEnabled = sounds.toggle();
    const volumeHighIcon = document.getElementById('volume-high-icon');
    const volumeOffIcon = document.getElementById('volume-off-icon');
    if (soundEnabled) {
        volumeHighIcon.style.display = 'block';
        volumeOffIcon.style.display = 'none';
    } else {
        volumeHighIcon.style.display = 'none';
        volumeOffIcon.style.display = 'block';
    }
}

// Read current colors dynamically from CSS variables
function getThemeColors() {
    const rootStyle = getComputedStyle(document.body);
    return {
        primary: rootStyle.getPropertyValue('--primary-color').trim() || '#ff007f',
        secondary: rootStyle.getPropertyValue('--secondary-color').trim() || '#00f3ff',
        accent: rootStyle.getPropertyValue('--accent-color').trim() || '#9d4edd',
        bg: rootStyle.getPropertyValue('--canvas-bg').trim() || '#0b0716',
        text: rootStyle.getPropertyValue('--text-color').trim() || '#ffffff',
        muted: rootStyle.getPropertyValue('--text-muted').trim() || '#64748b'
    };
}

// Generate random grid position (not on snake, obstacles, or other items)
function getRandomGridPosition() {
    let position;
    let onSomething = true;
    while (onSomething) {
        position = {
            x: Math.floor(Math.random() * GRID_SIZE),
            y: Math.floor(Math.random() * GRID_SIZE)
        };
        onSomething = false;

        // Check snake
        for (let segment of snake) {
            if (segment.x === position.x && segment.y === position.y) {
                onSomething = true;
                break;
            }
        }

        // Check obstacles
        if (!onSomething) {
            for (let obs of obstacles) {
                if (obs.x === position.x && obs.y === position.y) {
                    onSomething = true;
                    break;
                }
            }
        }

        // Check existing food
        if (!onSomething && food.x === position.x && food.y === position.y) {
            onSomething = true;
        }

        // Check powerup
        if (!onSomething && powerupItem && powerupItem.x === position.x && powerupItem.y === position.y) {
            onSomething = true;
        }
    }
    return position;
}

// Generate regular food
function spawnFood() {
    food = getRandomGridPosition();
}

// Maybe spawn a powerup item (20% chance on eating food, if one doesn't exist)
function checkSpawnPowerup() {
    if (powerupItem || activePowerup) return;
    if (Math.random() > 0.25) return; // 25% chance

    const pos = getRandomGridPosition();
    const types = ['double', 'slow', 'shield', 'shrink'];
    const selectedType = types[Math.floor(Math.random() * types.length)];
    
    let color = '#ffff00'; // double
    if (selectedType === 'slow') color = '#00f3ff';
    if (selectedType === 'shield') color = '#cc00ff';
    if (selectedType === 'shrink') color = '#39ff14';

    powerupItem = {
        x: pos.x,
        y: pos.y,
        type: selectedType,
        color: color,
        pulse: 0
    };
}

// Initialize obstacles
function buildObstacles() {
    obstacles = [];
    if (gameMode !== 'obstacles') return;

    // Build some symmetrical columns/boxes depending on difficulty
    const count = difficulty === 'easy' ? 4 : difficulty === 'medium' ? 8 : 12;
    for (let i = 0; i < count; i++) {
        // Generate random blocks but keep center clear
        let x = Math.floor(Math.random() * (GRID_SIZE - 4)) + 2;
        let y = Math.floor(Math.random() * (GRID_SIZE - 4)) + 2;
        // Don't spawn on starting position (grid center)
        if (Math.abs(x - 10) < 3 && Math.abs(y - 10) < 3) {
            i--; // try again
            continue;
        }
        obstacles.push({ x, y });
    }
}

// Start Game Engine
function startGame() {
    isPlaying = true;
    isPaused = false;
    score = 0;
    activePowerup = null;
    powerupItem = null;
    particles.clear();

    // Initial snake position (moving right, length 4)
    snake = [
        { x: 10, y: 10 },
        { x: 9, y: 10 },
        { x: 8, y: 10 },
        { x: 7, y: 10 }
    ];
    direction = { x: 1, y: 0 };
    nextDirection = { x: 1, y: 0 };

    buildObstacles();
    spawnFood();

    // Reset base interval
    if (difficulty === 'easy') gameInterval = 140;
    else if (difficulty === 'medium') gameInterval = 90;
    else gameInterval = 55;

    // Time Attack timer setup
    if (gameMode === 'timeattack') {
        timeAttackSeconds = 60;
        hudTimerContainer.style.display = 'block';
        hudTimer.textContent = timeAttackSeconds + 's';
        clearInterval(gameTimerInterval);
        gameTimerInterval = setInterval(() => {
            if (!isPaused && isPlaying) {
                timeAttackSeconds--;
                hudTimer.textContent = timeAttackSeconds + 's';
                if (timeAttackSeconds <= 0) {
                    gameOver();
                }
            }
        }, 1000);
    } else {
        hudTimerContainer.style.display = 'none';
        clearInterval(gameTimerInterval);
    }

    // UI transitions
    menuScreen.classList.remove('active');
    gameScreen.classList.add('active');
    pauseOverlay.classList.remove('active');
    gameoverOverlay.classList.remove('active');

    // Reset scores display
    hudScore.textContent = '000';
    hudHighScore.textContent = String(highScore[gameMode] || 0).padStart(3, '0');
    hudMode.textContent = gameMode.toUpperCase();
    activePowerupBar.style.display = 'none';

    // Start gameloop
    lastFrameTime = performance.now();
    requestAnimationFrame(gameLoop);
}

// Main game loop using delta time for precise tick rates
function gameLoop(currentTime) {
    if (!isPlaying) return;
    if (isPaused) {
        lastFrameTime = currentTime;
        requestAnimationFrame(gameLoop);
        return;
    }

    // Handle powerup timers decay
    if (activePowerup) {
        const delta = currentTime - lastFrameTime;
        activePowerup.durationLeft -= delta;
        
        // Update powerup display
        activePowerupBar.style.display = 'flex';
        activePowerupText.textContent = activePowerup.type.toUpperCase() + ' MODE';
        activePowerupText.style.color = activePowerup.color;
        activePowerupTimer.textContent = Math.ceil(activePowerup.durationLeft / 1000) + 's';
        
        if (activePowerup.durationLeft <= 0) {
            activePowerup = null;
            activePowerupBar.style.display = 'none';
        }
    }

    const currentInterval = activePowerup && activePowerup.type === 'slow' ? gameInterval * 1.6 : gameInterval;

    if (currentTime - lastFrameTime >= currentInterval) {
        updateGame();
        lastFrameTime = currentTime;
    }

    // Render always (allows smooth particles and powerup pulses!)
    renderGame();

    requestAnimationFrame(gameLoop);
}

// Game State Update per tick
function updateGame() {
    // Commit requested direction
    direction = nextDirection;

    // Calculate new head position
    const head = snake[0];
    const newHead = {
        x: head.x + direction.x,
        y: head.y + direction.y
    };

    // Edge collision logic based on game mode
    if (gameMode === 'timeattack') {
        // Wrap around edge
        if (newHead.x < 0) newHead.x = GRID_SIZE - 1;
        if (newHead.x >= GRID_SIZE) newHead.x = 0;
        if (newHead.y < 0) newHead.y = GRID_SIZE - 1;
        if (newHead.y >= GRID_SIZE) newHead.y = 0;
    } else {
        // Solid bounds
        if (newHead.x < 0 || newHead.x >= GRID_SIZE || newHead.y < 0 || newHead.y >= GRID_SIZE) {
            if (activePowerup && activePowerup.type === 'shield') {
                sounds.playShieldLost();
                particles.spawn(head.x * 20 + 10, head.y * 20 + 10, activePowerup.color, 25);
                activePowerup = null;
                activePowerupBar.style.display = 'none';
                // Bounce/reflect snake or stand still instead of dying
                direction = { x: -direction.x, y: -direction.y };
                nextDirection = direction;
                return;
            } else {
                gameOver();
                return;
            }
        }
    }

    // Self-collision checks
    for (let segment of snake) {
        if (segment.x === newHead.x && segment.y === newHead.y) {
            if (activePowerup && activePowerup.type === 'shield') {
                sounds.playShieldLost();
                particles.spawn(newHead.x * 20 + 10, newHead.y * 20 + 10, activePowerup.color, 25);
                activePowerup = null;
                activePowerupBar.style.display = 'none';
                return;
            } else {
                gameOver();
                return;
            }
        }
    }

    // Obstacle collision checks
    for (let obs of obstacles) {
        if (obs.x === newHead.x && obs.y === newHead.y) {
            if (activePowerup && activePowerup.type === 'shield') {
                sounds.playShieldLost();
                particles.spawn(newHead.x * 20 + 10, newHead.y * 20 + 10, activePowerup.color, 25);
                activePowerup = null;
                activePowerupBar.style.display = 'none';
                // push snake away/stop
                return;
            } else {
                gameOver();
                return;
            }
        }
    }

    // Move Snake head
    snake.unshift(newHead);

    // EATING FOOD
    if (newHead.x === food.x && newHead.y === food.y) {
        // Score points
        let points = activePowerup && activePowerup.type === 'double' ? 20 : 10;
        score += points;
        totalApplesEaten++;

        // Spawn particles
        const colors = getThemeColors();
        particles.spawn(food.x * 20 + 10, food.y * 20 + 10, colors.secondary, 15);
        sounds.playEat();

        // Increment time in Time Attack
        if (gameMode === 'timeattack') {
            timeAttackSeconds = Math.min(99, timeAttackSeconds + 3);
            hudTimer.textContent = timeAttackSeconds + 's';
        }

        // Spawn new food
        spawnFood();
        checkSpawnPowerup();
        saveStats();

        // Keep tail (growing length)
    } 
    // EATING POWERUP
    else if (powerupItem && newHead.x === powerupItem.x && newHead.y === powerupItem.y) {
        sounds.playPowerup();
        particles.spawn(powerupItem.x * 20 + 10, powerupItem.y * 20 + 10, powerupItem.color, 25);

        // Apply effect
        if (powerupItem.type === 'shrink') {
            // Shrink length by 3 segments, not dropping below 2
            const newLen = Math.max(2, snake.length - 3);
            snake.splice(newLen);
        } else {
            activePowerup = {
                type: powerupItem.type,
                color: powerupItem.color,
                durationLeft: 8000, // 8 seconds duration
                maxDuration: 8000
            };
        }

        powerupItem = null;
        snake.pop(); // snake doesn't grow when eating powerups
    } else {
        // Standard step, pop tail
        snake.pop();
    }

    // Update HUD Score
    hudScore.textContent = String(score).padStart(3, '0');
    if (score > (highScore[gameMode] || 0)) {
        highScore[gameMode] = score;
        hudHighScore.textContent = String(score).padStart(3, '0');
    }
}

// Canvas Drawing
function renderGame() {
    const colors = getThemeColors();

    // Clear canvas
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw background grid lines (sleek neon vibe)
    ctx.strokeStyle = theme === 'retro' ? 'rgba(57, 255, 20, 0.05)' : 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= GRID_SIZE; i++) {
        // vertical
        ctx.beginPath();
        ctx.moveTo(i * 20, 0);
        ctx.lineTo(i * 20, canvas.height);
        ctx.stroke();

        // horizontal
        ctx.beginPath();
        ctx.moveTo(0, i * 20);
        ctx.lineTo(canvas.width, i * 20);
        ctx.stroke();
    }

    // Draw Obstacles
    ctx.fillStyle = colors.muted;
    obstacles.forEach(obs => {
        ctx.save();
        ctx.shadowBlur = 6;
        ctx.shadowColor = colors.muted;
        ctx.fillRect(obs.x * 20 + 2, obs.y * 20 + 2, 16, 16);
        ctx.restore();
    });

    // Draw Food
    ctx.save();
    ctx.fillStyle = colors.secondary;
    ctx.shadowBlur = 10;
    ctx.shadowColor = colors.secondary;
    ctx.beginPath();
    // Pulse animation
    const scale = 1 + Math.sin(performance.now() / 150) * 0.1;
    ctx.arc(food.x * 20 + 10, food.y * 20 + 10, 7 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Draw Powerup Item
    if (powerupItem) {
        powerupItem.pulse += 0.1;
        ctx.save();
        ctx.fillStyle = powerupItem.color;
        ctx.shadowBlur = 15;
        ctx.shadowColor = powerupItem.color;
        
        // draw floating outer ring
        ctx.strokeStyle = powerupItem.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(powerupItem.x * 20 + 10, powerupItem.y * 20 + 10, 9 + Math.sin(powerupItem.pulse) * 3, 0, Math.PI * 2);
        ctx.stroke();

        // draw center dot
        ctx.beginPath();
        ctx.arc(powerupItem.x * 20 + 10, powerupItem.y * 20 + 10, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // Draw Snake
    snake.forEach((segment, idx) => {
        const isHead = idx === 0;
        ctx.save();

        if (isHead) {
            // Draw head with primary color or active powerup indicator glow
            ctx.fillStyle = activePowerup ? activePowerup.color : colors.primary;
            ctx.shadowBlur = 14;
            ctx.shadowColor = activePowerup ? activePowerup.color : colors.primary;
            
            ctx.beginPath();
            ctx.roundRect(segment.x * 20 + 1, segment.y * 20 + 1, 18, 18, 5);
            ctx.fill();

            // Draw eyes based on direction
            ctx.fillStyle = '#000000';
            const eyeSize = 3;
            let eye1 = { x: 0, y: 0 };
            let eye2 = { x: 0, y: 0 };

            if (direction.x > 0) { // Right
                eye1 = { x: segment.x * 20 + 13, y: segment.y * 20 + 5 };
                eye2 = { x: segment.x * 20 + 13, y: segment.y * 20 + 13 };
            } else if (direction.x < 0) { // Left
                eye1 = { x: segment.x * 20 + 5, y: segment.y * 20 + 5 };
                eye2 = { x: segment.x * 20 + 5, y: segment.y * 20 + 13 };
            } else if (direction.y > 0) { // Down
                eye1 = { x: segment.x * 20 + 5, y: segment.y * 20 + 13 };
                eye2 = { x: segment.x * 20 + 13, y: segment.y * 20 + 13 };
            } else { // Up
                eye1 = { x: segment.x * 20 + 5, y: segment.y * 20 + 5 };
                eye2 = { x: segment.x * 20 + 13, y: segment.y * 20 + 5 };
            }

            ctx.beginPath();
            ctx.arc(eye1.x, eye1.y, eyeSize, 0, Math.PI * 2);
            ctx.arc(eye2.x, eye2.y, eyeSize, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // Draw body with soft color fade down the tail
            const factor = idx / snake.length;
            ctx.fillStyle = colors.primary;
            ctx.globalAlpha = 1 - factor * 0.7; // fade tail out

            ctx.beginPath();
            ctx.roundRect(segment.x * 20 + 2, segment.y * 20 + 2, 16, 16, 4);
            ctx.fill();
        }
        ctx.restore();
    });

    // Update and draw particles
    particles.update();
    particles.draw(ctx);
}

// Game Over handler
function gameOver() {
    isPlaying = false;
    clearInterval(gameTimerInterval);
    sounds.playDeath();

    // Check high score achievements
    const scoreVal = score;
    let isNewRecord = false;
    if (scoreVal > (highScore[gameMode] || 0)) {
        highScore[gameMode] = scoreVal;
        isNewRecord = true;
    }
    saveStats();

    // Show Game Over panel
    finalScoreSpan.textContent = scoreVal;
    newHighScoreMsg.style.display = isNewRecord ? 'block' : 'none';
    gameoverOverlay.classList.add('active');
}

// Pause/Resume toggles
function setPaused(state) {
    if (!isPlaying) return;
    isPaused = state;
    sounds.playClick();
    if (isPaused) {
        pauseOverlay.classList.add('active');
    } else {
        pauseOverlay.classList.remove('active');
        lastFrameTime = performance.now(); // reset delta time helper
    }
}

// Input Controllers (Keyboard)
window.addEventListener('keydown', e => {
    // Prevent default arrow behavior
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
    }

    if (!isPlaying) return;

    if (e.key === ' ' || e.key === 'p' || e.key === 'P') {
        setPaused(!isPaused);
        return;
    }

    if (isPaused) return;

    switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
            if (direction.y !== 1) nextDirection = { x: 0, y: -1 };
            break;
        case 'ArrowDown':
        case 's':
        case 'S':
            if (direction.y !== -1) nextDirection = { x: 0, y: 1 };
            break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
            if (direction.x !== 1) nextDirection = { x: -1, y: 0 };
            break;
        case 'ArrowRight':
        case 'd':
        case 'D':
            if (direction.x !== -1) nextDirection = { x: 1, y: 0 };
            break;
    }
});

// Setup Touch Screen Swipe gestures
let touchStartX = 0;
let touchStartY = 0;
canvas.addEventListener('touchstart', e => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
}, { passive: true });

canvas.addEventListener('touchend', e => {
    if (!isPlaying || isPaused) return;
    const diffX = e.changedTouches[0].clientX - touchStartX;
    const diffY = e.changedTouches[0].clientY - touchStartY;
    
    // Check threshold (must exceed 30px)
    if (Math.abs(diffX) > 30 || Math.abs(diffY) > 30) {
        if (Math.abs(diffX) > Math.abs(diffY)) {
            // Horizontal swipe
            if (diffX > 0 && direction.x !== -1) nextDirection = { x: 1, y: 0 };
            else if (diffX < 0 && direction.x !== 1) nextDirection = { x: -1, y: 0 };
        } else {
            // Vertical swipe
            if (diffY > 0 && direction.y !== -1) nextDirection = { x: 0, y: 1 };
            else if (diffY < 0 && direction.y !== 1) nextDirection = { x: 0, y: -1 };
        }
    }
}, { passive: true });

// Setup on-screen click/touch D-Pad
const dpadUp = document.getElementById('dpad-up');
const dpadDown = document.getElementById('dpad-down');
const dpadLeft = document.getElementById('dpad-left');
const dpadRight = document.getElementById('dpad-right');

dpadUp.addEventListener('click', () => {
    if (isPlaying && !isPaused && direction.y !== 1) nextDirection = { x: 0, y: -1 };
});
dpadDown.addEventListener('click', () => {
    if (isPlaying && !isPaused && direction.y !== -1) nextDirection = { x: 0, y: 1 };
});
dpadLeft.addEventListener('click', () => {
    if (isPlaying && !isPaused && direction.x !== 1) nextDirection = { x: -1, y: 0 };
});
dpadRight.addEventListener('click', () => {
    if (isPlaying && !isPaused && direction.x !== -1) nextDirection = { x: 1, y: 0 };
});

// UI Event Handlers
startGameBtn.addEventListener('click', () => {
    sounds.playClick();
    startGame();
});

resumeBtn.addEventListener('click', () => {
    setPaused(false);
});

restartBtn.addEventListener('click', () => {
    sounds.playClick();
    startGame();
});

exitBtn.addEventListener('click', () => {
    sounds.playClick();
    isPlaying = false;
    clearInterval(gameTimerInterval);
    gameoverOverlay.classList.remove('active');
    gameScreen.classList.remove('active');
    menuScreen.classList.add('active');
    updateMenuStats();
});

gameHomeBtn.addEventListener('click', () => {
    sounds.playClick();
    if (confirm('Back to menu? Current game session progress will be lost.')) {
        isPlaying = false;
        clearInterval(gameTimerInterval);
        gameScreen.classList.remove('active');
        menuScreen.classList.add('active');
        updateMenuStats();
    }
});

gamePauseBtn.addEventListener('click', () => {
    setPaused(!isPaused);
});

gameMuteBtn.addEventListener('click', () => {
    toggleMute();
});

// Selector Button Groups logic
modeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        sounds.playClick();
        modeBtns.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        gameMode = btn.getAttribute('data-mode');
        updateMenuStats();
    });
});

diffBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        sounds.playClick();
        diffBtns.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        difficulty = btn.getAttribute('data-difficulty');
    });
});

// Theme switcher logic
themeCircles.forEach(circle => {
    circle.addEventListener('click', () => {
        sounds.playClick();
        themeCircles.forEach(c => c.classList.remove('selected'));
        circle.classList.add('selected');
        
        theme = circle.getAttribute('data-theme-id');
        document.body.setAttribute('data-theme', theme);
        
        // Remove special arcade class if not retro theme
        if (theme === 'retro') {
            document.body.classList.add('retro-arcade');
        } else {
            document.body.classList.remove('retro-arcade');
        }
    });
});

// On load initializations
window.addEventListener('DOMContentLoaded', () => {
    loadStats();
    // Start with blank background grid drawing on canvas
    const colors = getThemeColors();
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
});
