// ========================================
// WORLDFORM — THREE.JS WORLD ENGINE
// FINAL POLISH — PART 2: KEYBOARD & RENDER LIFECYCLE
// ========================================

import * as THREE from "three";

import { OrbitControls } from "three/addons/controls/OrbitControls.js";


// ========================================
// 01. ADAPTIVE QUALITY SYSTEM
// ========================================

const deviceMemory = Number(navigator.deviceMemory) || 8;

const hardwareThreads = Number(
    navigator.hardwareConcurrency
) || 8;

const isCompactViewport = window.matchMedia(
    "(max-width: 768px)"
).matches;

const isLowPowerDevice =
    isCompactViewport ||
    deviceMemory <= 4 ||
    hardwareThreads <= 4;


const QUALITY = Object.freeze({

    pixelRatioCap: isLowPowerDevice ? 1.25 : 1.65,

    textureWidth: isLowPowerDevice ? 256 : 512,

    textureHeight: isLowPowerDevice ? 128 : 256,

    terrainSegments: isLowPowerDevice ? 80 : 128,

    cloudSegments: isLowPowerDevice ? 64 : 96,

    shadowMapSize: isLowPowerDevice ? 512 : 1024,

    starCount: isLowPowerDevice ? 350 : 650,

    anisotropy: isLowPowerDevice ? 2 : 4,

    forestFeatures: isLowPowerDevice ? 24 : 38,

    otherFeatures: isLowPowerDevice ? 18 : 28,

    ringSegments: isLowPowerDevice ? 120 : 180

});


// Avoid recreating this array during every noise calculation.

const CLOUD_NOISE_FREQUENCIES = [

    4,

    8,

    16,

    32,

    64

];


// ========================================
// 02. SCENE VARIABLES
// ========================================

let scene;
let camera;
let renderer;
let controls;

let isInteracting = false;

const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
).matches;

let previousFrameTime = null;

let planetMotionTime = 0;
let environmentMotionTime = 0;

let worldRoot;
let planet;
let planetMaterial;
let atmosphereMaterial;
let atmosphere;

let starField;
let resizeObserver;

let cloudLayer;
let cloudTexture;
let cloudMaterial;

let outerAtmosphere;

let surfaceDetailTexture;

let biomeFeatures = null;

// Track whether the 3D world is visible so the render loop can fully pause.
let isWorldSceneActive = false;
let worldStageObserver = null;


// ========================================
// 03. BIOME COLORS
// ========================================

const biomeColors = {

    "Volcanic Expanse": 0x9b4b36,

    "Frozen Tundra": 0x8caab8,

    "Ancient Forest": 0x486a4b,

    "Crystal Desert": 0xd9a75d,

    "Oceanic Abyss": 0x285d78,

    "Neon Wasteland": 0x73508c

};


const atmosphereColors = {

    "Ethereal Mist": 0xb2a6d8,

    "Crimson Haze": 0xe75c48,

    "Starlit Silence": 0x91a6c8,

    "Electric Storm": 0x6d8ee8,

    "Golden Twilight": 0xe3a34d,

    "Astral Glow": 0xad78ef

};


// ========================================
// 04. SEEDED RANDOM GENERATOR
// ========================================

function createRandomGenerator(seed) {

    let state = seed >>> 0;

    return function() {

        state = (

            Math.imul(state, 1664525) + 1013904223

        ) >>> 0;

        return state / 4294967296;

    };

}


// ========================================
// 05. CREATE SPACE STARS
// ========================================

function createStars(seed) {

    const random = createRandomGenerator(seed);

    const positions = [];

    for (let i = 0; i < QUALITY.starCount; i++) {

        const radius = 4.5 + random() * 8;

        const theta = random() * Math.PI * 2;

        const phi = Math.acos(2 * random() - 1);


        const x = radius * Math.sin(phi) * Math.cos(theta);

        const y = radius * Math.sin(phi) * Math.sin(theta);

        const z = radius * Math.cos(phi);


        positions.push(x, y, z);

    }


    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(

        "position",

        new THREE.Float32BufferAttribute(positions, 3)

    );


    const material = new THREE.PointsMaterial({

        color: 0xd7d1c8,

        size: 0.025,

        transparent: true,

        opacity: 0.75,

        sizeAttenuation: true

    });


    return new THREE.Points(geometry, material);

}


// ========================================
// 06. CLOUD NOISE GENERATOR
// ========================================

function cloudHash2D(x, y, seed) {

    const value = Math.sin(

        x * 127.1 +

        y * 311.7 +

        (seed % 100000) * 0.013

    ) * 43758.5453;


    return value - Math.floor(value);

}


function fadeCloudNoise(t) {

    return t * t * t * (t * (t * 6 - 15) + 10);

}


function cloudValueNoise2D(

    x,

    y,

    seed,

    periodX,

    periodY

) {

    const x0 = Math.floor(x);

    const y0 = Math.floor(y);


    const x1 = (x0 + 1) % periodX;

    const y1 = (y0 + 1) % periodY;


    const sx = fadeCloudNoise(x - x0);

    const sy = fadeCloudNoise(y - y0);


    const n00 = cloudHash2D(x0, y0, seed);

    const n10 = cloudHash2D(x1, y0, seed);

    const n01 = cloudHash2D(x0, y1, seed);

    const n11 = cloudHash2D(x1, y1, seed);


    const nx0 = THREE.MathUtils.lerp(

        n00,

        n10,

        sx

    );


    const nx1 = THREE.MathUtils.lerp(

        n01,

        n11,

        sx

    );


    return THREE.MathUtils.lerp(

        nx0,

        nx1,

        sy

    );

}


// Optimized fractal noise calculation.

function fractalCloudNoise(u, v, seed) {

    let total = 0;

    let amplitude = 0.5;

    let maxValue = 0;


    for (

        let octave = 0;

        octave < CLOUD_NOISE_FREQUENCIES.length;

        octave++

    ) {

        const frequency = CLOUD_NOISE_FREQUENCIES[octave];


        const noise = cloudValueNoise2D(

            u * frequency,

            v * (frequency / 2),

            seed + octave * 977,

            frequency,

            frequency / 2

        );


        total += noise * amplitude;

        maxValue += amplitude;


        amplitude *= 0.5;

    }


    return total / maxValue;

}


// ========================================
// 07. CREATE PROCEDURAL CLOUD TEXTURE
// ========================================

function createCloudTexture(seed) {

    const width = QUALITY.textureWidth;

    const height = QUALITY.textureHeight;


    const canvas = document.createElement("canvas");

    canvas.width = width;

    canvas.height = height;


    const context = canvas.getContext("2d");


    if (!context) {

        throw new Error(

            "Unable to create procedural cloud texture."

        );

    }


    const imageData = context.createImageData(

        width,

        height

    );


    const pixels = imageData.data;


    const inverseWidth = 1 / width;

    const inverseHeight = 1 / height;


    for (let y = 0; y < height; y++) {

        for (let x = 0; x < width; x++) {

            const u = x * inverseWidth;

            const v = y * inverseHeight;


            const baseNoise = fractalCloudNoise(

                u,

                v,

                seed

            );


            const detailNoise = cloudValueNoise2D(

                u * 96,

                v * 48,

                seed + 7919,

                96,

                48

            );


            const cloudField =

                baseNoise * 0.78 +

                detailNoise * 0.22;


            const density = THREE.MathUtils.smoothstep(

                cloudField,

                0.48,

                0.62

            );


            const cloudAlpha = THREE.MathUtils.clamp(

                density * 0.82,

                0,

                0.90

            );


            const index = (y * width + x) * 4;


            pixels[index] = 255;

            pixels[index + 1] = 255;

            pixels[index + 2] = 255;

            pixels[index + 3] = Math.round(

                cloudAlpha * 255

            );

        }

    }


    context.putImageData(

        imageData,

        0,

        0

    );


    const texture = new THREE.CanvasTexture(canvas);


    texture.wrapS = THREE.RepeatWrapping;

    texture.wrapT = THREE.ClampToEdgeWrapping;

    texture.colorSpace = THREE.SRGBColorSpace;

    texture.anisotropy = Math.min(

        renderer.capabilities.getMaxAnisotropy(),

        QUALITY.anisotropy

    );


    texture.needsUpdate = true;


    return texture;

}


// ========================================
// 08. CLEAR PREVIOUS CLOUD LAYER
// ========================================

function clearCloudLayer() {

    if (cloudLayer && worldRoot) {

        worldRoot.remove(cloudLayer);

    }


    if (cloudLayer && cloudLayer.geometry) {

        cloudLayer.geometry.dispose();

    }


    if (cloudMaterial) {

        cloudMaterial.dispose();

    }


    if (cloudTexture) {

        cloudTexture.dispose();

    }


    cloudLayer = null;

    cloudMaterial = null;

    cloudTexture = null;

}


// ========================================
// 09. CREATE 3D CLOUD LAYER
// ========================================

function createCloudLayer(seed, atmosphereColor) {

    if (!worldRoot) return;


    clearCloudLayer();


    cloudTexture = createCloudTexture(seed);


    const cloudTint = new THREE.Color(0xffffff);


    cloudTint.lerp(

        new THREE.Color(atmosphereColor),

        0.16

    );


    cloudMaterial = new THREE.MeshStandardMaterial({

        color: cloudTint,

        map: cloudTexture,

        transparent: true,

        opacity: 0.72,

        depthWrite: false,

        roughness: 1,

        metalness: 0,

        side: THREE.FrontSide,

        alphaTest: 0.015

    });


    const cloudGeometry = new THREE.SphereGeometry(

        1.49,

        QUALITY.cloudSegments,

        QUALITY.cloudSegments

    );


    cloudLayer = new THREE.Mesh(

        cloudGeometry,

        cloudMaterial

    );


    cloudLayer.renderOrder = 2;


    const random = createRandomGenerator(

        (seed ^ 0x85ebca6b) >>> 0

    );


    cloudLayer.rotation.y =

        random() * Math.PI * 2;


    cloudLayer.rotation.x =

        random() * 0.04;


    worldRoot.add(cloudLayer);

}


// ========================================
// 10. SURFACE DETAIL TEXTURE GENERATOR
// ========================================

function createSurfaceDetailTexture(seed, biome) {

    const width = QUALITY.textureWidth;

    const height = QUALITY.textureHeight;


    const canvas = document.createElement("canvas");

    canvas.width = width;

    canvas.height = height;


    const context = canvas.getContext("2d");


    if (!context) {

        throw new Error(

            "Unable to create surface detail texture."

        );

    }


    const imageData = context.createImageData(

        width,

        height

    );


    const pixels = imageData.data;


    const biomeSettings = {

        "Volcanic Expanse": {

            large: 0.32,

            medium: 0.38,

            fine: 0.30,

            contrast: 1.55

        },

        "Frozen Tundra": {

            large: 0.58,

            medium: 0.29,

            fine: 0.13,

            contrast: 1.25

        },

        "Ancient Forest": {

            large: 0.40,

            medium: 0.37,

            fine: 0.23,

            contrast: 1.35

        },

        "Crystal Desert": {

            large: 0.30,

            medium: 0.42,

            fine: 0.28,

            contrast: 1.55

        },

        "Oceanic Abyss": {

            large: 0.62,

            medium: 0.27,

            fine: 0.11,

            contrast: 1.15

        },

        "Neon Wasteland": {

            large: 0.35,

            medium: 0.40,

            fine: 0.25,

            contrast: 1.50

        }

    };


    const settings = biomeSettings[biome] ||

        biomeSettings["Volcanic Expanse"];


    const inverseWidth = 1 / width;

    const inverseHeight = 1 / height;


    for (let y = 0; y < height; y++) {

        for (let x = 0; x < width; x++) {

            const u = x * inverseWidth;

            const v = y * inverseHeight;


            const largeNoise = fractalCloudNoise(

                u,

                v,

                seed + 1831

            );


            const mediumNoise = cloudValueNoise2D(

                u * 128,

                v * 64,

                seed + 7919,

                128,

                64

            );


            const fineNoise = cloudValueNoise2D(

                u * 256,

                v * 128,

                seed + 15401,

                256,

                128

            );


            let surfaceValue =

                largeNoise * settings.large +

                mediumNoise * settings.medium +

                fineNoise * settings.fine;


            surfaceValue =

                0.5 +

                (surfaceValue - 0.5) * settings.contrast;


            surfaceValue = THREE.MathUtils.clamp(

                surfaceValue,

                0.12,

                0.88

            );


            const pixelValue = Math.round(

                surfaceValue * 255

            );


            const index = (y * width + x) * 4;


            pixels[index] = pixelValue;

            pixels[index + 1] = pixelValue;

            pixels[index + 2] = pixelValue;

            pixels[index + 3] = 255;

        }

    }


    context.putImageData(

        imageData,

        0,

        0

    );


    const texture = new THREE.CanvasTexture(canvas);


    texture.wrapS = THREE.RepeatWrapping;

    texture.wrapT = THREE.ClampToEdgeWrapping;

    texture.colorSpace = THREE.NoColorSpace;


    texture.anisotropy = Math.min(

        renderer.capabilities.getMaxAnisotropy(),

        QUALITY.anisotropy

    );


    texture.needsUpdate = true;


    return texture;

}


// ========================================
// 11. CLEAR PREVIOUS SURFACE TEXTURE
// ========================================

function clearSurfaceDetailTexture() {

    if (surfaceDetailTexture) {

        surfaceDetailTexture.dispose();

        surfaceDetailTexture = null;

    }


    if (planetMaterial) {

        planetMaterial.bumpMap = null;

        planetMaterial.roughnessMap = null;

    }

}


// ========================================
// 12. RESIZE RENDERER
// ========================================

function resizeRenderer() {

    if (!renderer || !camera) return;


    const canvas = renderer.domElement;

    const width = canvas.clientWidth;

    const height = canvas.clientHeight;


    if (!width || !height) return;


    renderer.setSize(width, height, false);


    camera.aspect = width / height;

    camera.updateProjectionMatrix();


    if (worldRoot) {

        const scale = Math.min(1, camera.aspect / 1.2);

        worldRoot.scale.setScalar(

            Math.max(0.72, scale)

        );

    }

}


// ========================================
// 13. KEYBOARD & VISIBILITY CONTROLS
// ========================================

function zoomCameraBy(factor) {

    if (!camera || !controls) return;


    const offset = camera.position.clone().sub(controls.target);

    const currentDistance = offset.length();

    if (currentDistance === 0) return;


    const nextDistance = THREE.MathUtils.clamp(

        currentDistance * factor,

        controls.minDistance,

        controls.maxDistance

    );


    offset.setLength(nextDistance);

    camera.position.copy(controls.target).add(offset);

    controls.update();

}


function handleWorldKeyboard(event) {

    if (!worldRoot || !camera || !controls) return;


    // Do not intercept browser or assistive-technology shortcuts.

    if (event.altKey || event.ctrlKey || event.metaKey) return;


    const rotationStep = 0.12;

    let handled = true;


    switch (event.key) {

        case "ArrowLeft":

            worldRoot.rotation.y -= rotationStep;

            break;


        case "ArrowRight":

            worldRoot.rotation.y += rotationStep;

            break;


        case "ArrowUp":

            worldRoot.rotation.x = THREE.MathUtils.clamp(

                worldRoot.rotation.x - rotationStep,

                -1.2,

                1.2

            );

            break;


        case "ArrowDown":

            worldRoot.rotation.x = THREE.MathUtils.clamp(

                worldRoot.rotation.x + rotationStep,

                -1.2,

                1.2

            );

            break;


        case "+":

        case "=":

        case "Add":

            zoomCameraBy(0.88);

            break;


        case "-":

        case "_":

        case "Subtract":

            zoomCameraBy(1.14);

            break;


        default:

            handled = false;

    }


    if (handled) {

        event.preventDefault();

    }

}


function updateAnimationLoopState() {

    if (!renderer) return;


    const shouldRun = isWorldSceneActive && !document.hidden;


    renderer.setAnimationLoop(shouldRun ? animate : null);


    // Reset delta time after resuming to avoid a visible animation jump.

    if (shouldRun) {

        previousFrameTime = null;

    }

}


function setupWorldVisibilityTracking() {

    const worldStage = document.getElementById("world-stage");

    if (!worldStage) return;


    isWorldSceneActive = !worldStage.hidden;


    if (!worldStageObserver && "MutationObserver" in window) {

        worldStageObserver = new MutationObserver(function() {

            const isVisible = !worldStage.hidden;


            if (isVisible !== isWorldSceneActive) {

                isWorldSceneActive = isVisible;

                updateAnimationLoopState();

            }

        });


        worldStageObserver.observe(worldStage, {

            attributes: true,

            attributeFilter: ["hidden"]

        });

    }


    document.addEventListener(

        "visibilitychange",

        updateAnimationLoopState

    );


    window.addEventListener(

        "pageshow",

        updateAnimationLoopState

    );


    window.addEventListener("pagehide", function() {

        if (renderer) {

            renderer.setAnimationLoop(null);

        }

    });


    updateAnimationLoopState();

}


// ========================================
// 14. ANIMATION LOOP
// ========================================

function animate(time = 0) {

    if (!renderer || !scene || !camera) return;


    // Defensive guard: visibility tracking normally stops the loop entirely.

    if (document.hidden || !isWorldSceneActive) {

        previousFrameTime = null;

        return;

    }


    // Frame-independent delta time

    const deltaTime = previousFrameTime === null

        ? 0

        : Math.min(

            (time - previousFrameTime) / 1000,

            0.05

        );


    previousFrameTime = time;


    // Update animation clocks

    if (!prefersReducedMotion) {

        environmentMotionTime += deltaTime;


        if (!isInteracting) {

            planetMotionTime += deltaTime;

        }

    }


    // Planet rotation

    if (

        worldRoot &&

        !isInteracting &&

        !prefersReducedMotion

    ) {

        worldRoot.rotation.y += deltaTime * 0.06;


        worldRoot.rotation.z =

            Math.sin(planetMotionTime * 0.15) * 0.025;

    }


    // Independent cloud movement

    if (cloudLayer && !prefersReducedMotion) {

        cloudLayer.rotation.y += deltaTime * 0.12;


        cloudLayer.rotation.x =

            Math.sin(environmentMotionTime * 0.08) * 0.01;

    }


    // Atmospheric breathing

    if (

        atmosphereMaterial &&

        !prefersReducedMotion

    ) {

        atmosphereMaterial.opacity =

            0.13 +

            Math.sin(environmentMotionTime * 0.6) * 0.015;

    }


    // Star field movement

    if (starField && !prefersReducedMotion) {

        starField.rotation.y += deltaTime * 0.005;

    }


    // Update camera controls

    if (controls) {

        controls.update();

    }


    renderer.render(scene, camera);

}


// ========================================
// 15. INITIALIZE THREE.JS
// ========================================

function initializeWorld(canvas) {

    previousFrameTime = null;

    planetMotionTime = 0;

    environmentMotionTime = 0;

    isInteracting = false;


    // ========================================
    // RENDERER
    // ========================================

    renderer = new THREE.WebGLRenderer({

        canvas: canvas,

        antialias: true,

        alpha: true,

        powerPreference: "high-performance"

    });


    // Adaptive pixel ratio

    renderer.setPixelRatio(

        Math.min(

            window.devicePixelRatio || 1,

            QUALITY.pixelRatioCap

        )

    );


    renderer.outputColorSpace = THREE.SRGBColorSpace;

    renderer.setClearColor(0x000000, 0);


    // Shadow settings

    renderer.shadowMap.enabled = true;

    renderer.shadowMap.type = THREE.PCFShadowMap;

    renderer.shadowMap.autoUpdate = true;


    // Cinematic tone mapping

    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    renderer.toneMappingExposure = 1.05;


    // ========================================
    // SCENE
    // ========================================

    scene = new THREE.Scene();


    // ========================================
    // CAMERA
    // ========================================

    camera = new THREE.PerspectiveCamera(

        42,

        1,

        0.1,

        100

    );


    camera.position.set(0, 0, 5.6);


    // ========================================
    // INTERACTIVE CAMERA CONTROLS
    // ========================================

    controls = new OrbitControls(

        camera,

        renderer.domElement

    );


    controls.enableDamping = true;

    controls.dampingFactor = 0.06;

    controls.enableRotate = true;

    controls.enableZoom = true;

    controls.enablePan = false;

    controls.touches.ONE = THREE.TOUCH.ROTATE;

    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

    controls.rotateSpeed = 0.55;

    controls.zoomSpeed = 0.7;

    controls.minDistance = 3.8;

    controls.maxDistance = 8;

    controls.target.set(0, 0, 0);

    controls.update();


    // Detect interaction ONCE

    controls.addEventListener("start", function() {

        isInteracting = true;

    });


    controls.addEventListener("end", function() {

        isInteracting = false;

    });


    // Keyboard navigation is available when the canvas has focus.

    canvas.setAttribute(

        "aria-label",

        "Interactive 3D world. Focus this area and use the arrow keys to rotate the planet, plus and minus to zoom. You can also use your mouse or touch."

    );


    canvas.setAttribute(

        "aria-keyshortcuts",

        "ArrowLeft ArrowRight ArrowUp ArrowDown + -"

    );


    canvas.addEventListener("keydown", handleWorldKeyboard);


    // ========================================
    // 16. CINEMATIC LIGHTING SYSTEM
    // ========================================

    // Ambient Light

    const ambientLight = new THREE.HemisphereLight(

        0xc5d5e8,

        0x21120e,

        0.85

    );


    scene.add(ambientLight);


    // Main Directional Light

    const mainLight = new THREE.DirectionalLight(

        0xffffff,

        2.4

    );


    mainLight.position.set(-3, 4, 5);

    mainLight.castShadow = true;


    // Adaptive shadow resolution

    mainLight.shadow.mapSize.set(

        QUALITY.shadowMapSize,

        QUALITY.shadowMapSize

    );


    // Optimized shadow camera area

    mainLight.shadow.camera.left = -2.8;

    mainLight.shadow.camera.right = 2.8;

    mainLight.shadow.camera.top = 2.8;

    mainLight.shadow.camera.bottom = -2.8;


    mainLight.shadow.camera.near = 0.1;

    mainLight.shadow.camera.far = 12;


    mainLight.shadow.bias = -0.0001;

    mainLight.shadow.normalBias = 0.025;


    mainLight.shadow.camera.updateProjectionMatrix();


    scene.add(mainLight);


    // Cool Fill Light

    const fillLight = new THREE.DirectionalLight(

        0x9bbcff,

        0.55

    );


    fillLight.position.set(4, -2, 4);

    scene.add(fillLight);


    // Orange Rim Light

    const rimLight = new THREE.PointLight(

        0xff633e,

        8,

        12,

        2

    );


    rimLight.position.set(3, 0.5, -2.8);

    scene.add(rimLight);


    // ========================================
    // WORLD GROUP
    // ========================================

    worldRoot = new THREE.Group();

    scene.add(worldRoot);


    // ========================================
    // PLANET GEOMETRY
    // ========================================

    const planetGeometry = new THREE.SphereGeometry(

        1.35,

        QUALITY.terrainSegments,

        QUALITY.terrainSegments

    );


    planetMaterial = new THREE.MeshStandardMaterial({

        color: 0x9b4b36,

        roughness: 0.82,

        metalness: 0.08

    });


    planet = new THREE.Mesh(

        planetGeometry,

        planetMaterial

    );


    planet.castShadow = true;

    planet.receiveShadow = true;


    worldRoot.add(planet);


    // ========================================
    // INNER ATMOSPHERE
    // ========================================

    const atmosphereGeometry = new THREE.SphereGeometry(

        1.43,

        QUALITY.cloudSegments,

        QUALITY.cloudSegments

    );


    atmosphereMaterial = new THREE.MeshBasicMaterial({

        color: 0xe75c48,

        transparent: true,

        opacity: 0.14,

        side: THREE.BackSide,

        depthWrite: false

    });


    atmosphere = new THREE.Mesh(

        atmosphereGeometry,

        atmosphereMaterial

    );


    atmosphere.renderOrder = 1;

    worldRoot.add(atmosphere);


    // ========================================
    // ORBITAL RING
    // ========================================

    const ringGeometry = new THREE.TorusGeometry(

        1.95,

        0.012,

        8,

        QUALITY.ringSegments

    );


    const ringMaterial = new THREE.MeshBasicMaterial({

        color: 0xff805e,

        transparent: true,

        opacity: 0.65

    });


    const orbitRing = new THREE.Mesh(

        ringGeometry,

        ringMaterial

    );


    orbitRing.rotation.set(1.1, 0.18, -0.25);

    worldRoot.add(orbitRing);


    // ========================================
    // SMALL MOON
    // ========================================

    const moonGeometry = new THREE.SphereGeometry(

        0.09,

        20,

        20

    );


    const moonMaterial = new THREE.MeshStandardMaterial({

        color: 0xe6d8c8,

        roughness: 0.7

    });


    const moon = new THREE.Mesh(

        moonGeometry,

        moonMaterial

    );


    moon.position.set(2.05, 0.35, 0.1);

    moon.castShadow = true;

    moon.receiveShadow = true;


    worldRoot.add(moon);


    // ========================================
    // RESIZE OBSERVER
    // ========================================

    if ("ResizeObserver" in window) {

        resizeObserver = new ResizeObserver(function() {

            resizeRenderer();

        });


        resizeObserver.observe(canvas.parentElement);

    } else {

        window.addEventListener("resize", resizeRenderer);

    }


    resizeRenderer();


    // ========================================
    // START ANIMATION ONLY WHEN THE WORLD IS VISIBLE
    // ========================================

    setupWorldVisibilityTracking();

}


// ========================================
// 17. CREATE WORLD SCENE
// ========================================

export function createWorldScene(worldDNA) {

    const canvas = document.getElementById("world-canvas");


    if (!canvas) {

        console.error("World canvas was not found.");

        return;

    }


    // Initialize renderer once

    if (!renderer) {

        try {

            initializeWorld(canvas);

        } catch (error) {

            console.error(

                "Three.js initialization failed:",

                error

            );

            return;

        }

    }


    // Update Planet Color

    const planetColor =

        biomeColors[worldDNA.biome] || 0x9b4b36;


    planetMaterial.color.setHex(planetColor);


    // Generate procedural terrain

    updatePlanetTerrain(

        worldDNA.seed,

        worldDNA.biome

    );


    // Generate biome features

    createBiomeFeatures(

        worldDNA.seed,

        worldDNA.biome

    );


    // Update Atmosphere Color

    const atmosphereColor =

        atmosphereColors[worldDNA.atmosphere] || 0xe75c48;


    atmosphereMaterial.color.setHex(atmosphereColor);


    // Generate new procedural clouds

    createCloudLayer(

        worldDNA.seed,

        atmosphereColor

    );


    // Update outer atmosphere

    updateOuterAtmosphere(atmosphereColor);


    // Replace Star Field

    if (starField) {

        scene.remove(starField);

        starField.geometry.dispose();

        starField.material.dispose();

    }


    starField = createStars(worldDNA.seed);

    scene.add(starField);


    // Render Initial Frame

    resizeRenderer();

    renderer.render(scene, camera);

}


// ========================================
// 18. PROCEDURAL TERRAIN SYSTEM
// ========================================

function fadeNoise(t) {

    return t * t * t * (t * (t * 6 - 15) + 10);

}


function lerpNoise(a, b, t) {

    return a + (b - a) * t;

}


function hashNoise3D(x, y, z, seed) {

    const value = Math.sin(

        x * 127.1 +

        y * 311.7 +

        z * 74.7 +

        (seed % 100000) * 0.013

    ) * 43758.5453;


    return value - Math.floor(value);

}


function valueNoise3D(x, y, z, seed) {

    const x0 = Math.floor(x);

    const y0 = Math.floor(y);

    const z0 = Math.floor(z);


    const x1 = x0 + 1;

    const y1 = y0 + 1;

    const z1 = z0 + 1;


    const sx = fadeNoise(x - x0);

    const sy = fadeNoise(y - y0);

    const sz = fadeNoise(z - z0);


    const n000 = hashNoise3D(x0, y0, z0, seed);

    const n100 = hashNoise3D(x1, y0, z0, seed);

    const n010 = hashNoise3D(x0, y1, z0, seed);

    const n110 = hashNoise3D(x1, y1, z0, seed);

    const n001 = hashNoise3D(x0, y0, z1, seed);

    const n101 = hashNoise3D(x1, y0, z1, seed);

    const n011 = hashNoise3D(x0, y1, z1, seed);

    const n111 = hashNoise3D(x1, y1, z1, seed);


    const nx00 = lerpNoise(n000, n100, sx);

    const nx10 = lerpNoise(n010, n110, sx);

    const nx01 = lerpNoise(n001, n101, sx);

    const nx11 = lerpNoise(n011, n111, sx);


    const nxy0 = lerpNoise(nx00, nx10, sy);

    const nxy1 = lerpNoise(nx01, nx11, sy);


    return lerpNoise(nxy0, nxy1, sz);

}


function fractalNoise3D(x, y, z, seed) {

    let total = 0;

    let amplitude = 0.5;

    let frequency = 2.5;

    let maxValue = 0;


    for (let octave = 0; octave < 4; octave++) {

        const noise = valueNoise3D(

            x * frequency,

            y * frequency,

            z * frequency,

            seed + octave * 977

        );


        total += noise * amplitude;

        maxValue += amplitude;


        amplitude *= 0.5;

        frequency *= 2;

    }


    return total / maxValue;

}


// ========================================
// 19. BIOME SURFACE SYSTEM
// ========================================

const biomePalettes = {

    "Volcanic Expanse": [

        0x191314,

        0x3b211e,

        0x743126,

        0xb34b2d,

        0xe9874a

    ],

    "Frozen Tundra": [

        0x182431,

        0x36566d,

        0x6f9aaa,

        0xb7d3da,

        0xf0f4f2

    ],

    "Ancient Forest": [

        0x17251b,

        0x2e4b31,

        0x55724a,

        0x87965a,

        0xc2b982

    ],

    "Crystal Desert": [

        0x38251b,

        0x80502e,

        0xb77b42,

        0xd9aa68,

        0xf1d8a9

    ],

    "Oceanic Abyss": [

        0x101b32,

        0x173b59,

        0x246779,

        0x4a9996,

        0xa5d1c6

    ],

    "Neon Wasteland": [

        0x19152c,

        0x36244d,

        0x644078,

        0xa14e8c,

        0xe58ca4

    ]

};


// ========================================
// 20. BIOME TERRAIN PROFILES
// ========================================

const biomeTerrainProfiles = {

    "Volcanic Expanse": {

        height: 0.42,

        roughness: 0.88,

        metalness: 0.12,

        bumpScale: 0.035

    },

    "Frozen Tundra": {

        height: 0.28,

        roughness: 0.72,

        metalness: 0.04,

        bumpScale: 0.016

    },

    "Ancient Forest": {

        height: 0.24,

        roughness: 0.90,

        metalness: 0.02,

        bumpScale: 0.025

    },

    "Crystal Desert": {

        height: 0.20,

        roughness: 0.68,

        metalness: 0.15,

        bumpScale: 0.022

    },

    "Oceanic Abyss": {

        height: 0.16,

        roughness: 0.55,

        metalness: 0.12,

        bumpScale: 0.012

    },

    "Neon Wasteland": {

        height: 0.34,

        roughness: 0.58,

        metalness: 0.20,

        bumpScale: 0.026

    }

};


// ========================================
// 21. GENERATE BIOME TERRAIN
// ========================================

function updatePlanetTerrain(seed, biome) {

    if (!planet || !planetMaterial) return;


    const palette = biomePalettes[biome] ||

        biomePalettes["Volcanic Expanse"];


    const profile = biomeTerrainProfiles[biome] ||

        biomeTerrainProfiles["Volcanic Expanse"];


    // Adaptive geometry resolution

    const geometry = new THREE.SphereGeometry(

        1,

        QUALITY.terrainSegments,

        QUALITY.terrainSegments

    );


    const positions = geometry.attributes.position;

    const colors = new Float32Array(positions.count * 3);


    const direction = new THREE.Vector3();

    const colorA = new THREE.Color();

    const colorB = new THREE.Color();

    const vertexColor = new THREE.Color();


    for (let i = 0; i < positions.count; i++) {

        direction.fromBufferAttribute(

            positions,

            i

        ).normalize();


        const elevation = fractalNoise3D(

            direction.x,

            direction.y,

            direction.z,

            seed

        );


        const radius = 1.30 +

            (elevation - 0.5) * profile.height;


        positions.setXYZ(

            i,

            direction.x * radius,

            direction.y * radius,

            direction.z * radius

        );


        const colorPosition =

            THREE.MathUtils.clamp(elevation, 0, 0.9999) *

            (palette.length - 1);


        const lowerIndex = Math.floor(colorPosition);

        const upperIndex = Math.min(

            lowerIndex + 1,

            palette.length - 1

        );


        const colorMix = colorPosition - lowerIndex;


        colorA.setHex(palette[lowerIndex]);

        colorB.setHex(palette[upperIndex]);


        vertexColor

            .copy(colorA)

            .lerp(colorB, colorMix);


        colors[i * 3] = vertexColor.r;

        colors[i * 3 + 1] = vertexColor.g;

        colors[i * 3 + 2] = vertexColor.b;

    }


    geometry.setAttribute(

        "color",

        new THREE.BufferAttribute(colors, 3)

    );


    positions.needsUpdate = true;

    geometry.computeVertexNormals();


    // Replace surface detail texture

    clearSurfaceDetailTexture();


    surfaceDetailTexture = createSurfaceDetailTexture(

        seed,

        biome

    );


    planetMaterial.bumpMap = surfaceDetailTexture;

    planetMaterial.roughnessMap = surfaceDetailTexture;

    planetMaterial.bumpScale = profile.bumpScale;


    planetMaterial.vertexColors = true;

    planetMaterial.color.set(0xffffff);

    planetMaterial.roughness = profile.roughness;

    planetMaterial.metalness = profile.metalness;

    planetMaterial.needsUpdate = true;


    // Replace old geometry

    const previousGeometry = planet.geometry;

    planet.geometry = geometry;

    previousGeometry.dispose();

}


// ========================================
// 22. CLEAR PREVIOUS FEATURES
// ========================================

function clearBiomeFeatures() {

    if (!biomeFeatures || !worldRoot) return;


    worldRoot.remove(biomeFeatures);


    const geometries = new Set();

    const materials = new Set();


    biomeFeatures.traverse(function(child) {

        if (!child.isMesh) return;


        geometries.add(child.geometry);


        if (Array.isArray(child.material)) {

            child.material.forEach(material => {

                materials.add(material);

            });

        } else {

            materials.add(child.material);

        }

    });


    geometries.forEach(geometry => geometry.dispose());

    materials.forEach(material => material.dispose());


    biomeFeatures = null;

}


// ========================================
// 23. CREATE BIOME FEATURES
// ========================================

function createBiomeFeatures(seed, biome) {

    if (!worldRoot || !planet) return;


    clearBiomeFeatures();


    const random = createRandomGenerator(

        (seed ^ 0x9e3779b9) >>> 0

    );


    const profile = biomeTerrainProfiles[biome] ||

        biomeTerrainProfiles["Volcanic Expanse"];


    biomeFeatures = new THREE.Group();


    // Shared geometries

    const rockGeometry = new THREE.IcosahedronGeometry(

        0.055,

        0

    );


    const crystalGeometry = new THREE.OctahedronGeometry(

        0.055,

        0

    );


    const treeTrunkGeometry = new THREE.CylinderGeometry(

        0.012,

        0.022,

        0.12,

        5

    );


    const treeCrownGeometry = new THREE.ConeGeometry(

        0.075,

        0.20,

        5

    );


    const spikeGeometry = new THREE.ConeGeometry(

        0.045,

        0.20,

        5

    );


    // Biome materials

    const rockMaterial = new THREE.MeshStandardMaterial({

        color: biome === "Volcanic Expanse"

            ? 0x352321

            : 0x77736e,

        roughness: 0.95

    });


    const treeBarkMaterial = new THREE.MeshStandardMaterial({

        color: 0x65412a,

        roughness: 1

    });


    const treeLeavesMaterial = new THREE.MeshStandardMaterial({

        color: 0x456b3d,

        roughness: 0.95

    });


    const crystalMaterial = new THREE.MeshStandardMaterial({

        color: biome === "Frozen Tundra"

            ? 0xb5e5ee

            : 0xe2b46b,

        emissive: biome === "Frozen Tundra"

            ? 0x25485a

            : 0x573316,

        emissiveIntensity: 0.35,

        roughness: 0.32,

        metalness: 0.18

    });


    const neonMaterial = new THREE.MeshStandardMaterial({

        color: 0xb76de5,

        emissive: 0x612b91,

        emissiveIntensity: 0.8,

        roughness: 0.35

    });


    const coralMaterial = new THREE.MeshStandardMaterial({

        color: 0x4c9c91,

        roughness: 0.7

    });


    // Create one lava material instead of one per feature.

    const lavaMaterial = biome === "Volcanic Expanse"

        ? new THREE.MeshStandardMaterial({

            color: 0xff633e,

            emissive: 0xc52e12,

            emissiveIntensity: 1.2

        })

        : null;


    // Adaptive number of features

    const featureCount = biome === "Ancient Forest"

        ? QUALITY.forestFeatures

        : QUALITY.otherFeatures;


    const up = new THREE.Vector3(0, 1, 0);

    const direction = new THREE.Vector3();


    for (let i = 0; i < featureCount; i++) {

        const vertical = random() * 2 - 1;

        const angle = random() * Math.PI * 2;


        const horizontal = Math.sqrt(

            1 - vertical * vertical

        );


        direction.set(

            horizontal * Math.cos(angle),

            vertical,

            horizontal * Math.sin(angle)

        );


        const elevation = fractalNoise3D(

            direction.x,

            direction.y,

            direction.z,

            seed

        );


        const surfaceRadius = 1.30 +

            (elevation - 0.5) * profile.height;


        const feature = new THREE.Group();


        feature.position.copy(direction)

            .multiplyScalar(surfaceRadius + 0.006);


        feature.quaternion.setFromUnitVectors(

            up,

            direction

        );


        feature.rotateY(random() * Math.PI * 2);


        // ANCIENT FOREST

        if (biome === "Ancient Forest") {

            const trunk = new THREE.Mesh(

                treeTrunkGeometry,

                treeBarkMaterial

            );


            trunk.position.y = 0.055;

            feature.add(trunk);


            const crown = new THREE.Mesh(

                treeCrownGeometry,

                treeLeavesMaterial

            );


            crown.position.y = 0.19;

            feature.add(crown);

        }


        // FROZEN TUNDRA

        else if (biome === "Frozen Tundra") {

            const crystal = new THREE.Mesh(

                crystalGeometry,

                crystalMaterial

            );


            crystal.position.y = 0.075;


            crystal.scale.set(

                0.8 + random() * 0.5,

                2 + random() * 2,

                0.8 + random() * 0.5

            );


            feature.add(crystal);

        }


        // CRYSTAL DESERT

        else if (biome === "Crystal Desert") {

            const crystal = new THREE.Mesh(

                spikeGeometry,

                crystalMaterial

            );


            crystal.position.y = 0.09;


            crystal.scale.setScalar(

                0.8 + random() * 1.2

            );


            feature.add(crystal);

        }


        // OCEANIC ABYSS

        else if (biome === "Oceanic Abyss") {

            const coral = new THREE.Mesh(

                spikeGeometry,

                coralMaterial

            );


            coral.position.y = 0.07;


            coral.scale.set(

                1 + random(),

                1 + random() * 1.5,

                1 + random()

            );


            feature.add(coral);

        }


        // NEON WASTELAND

        else if (biome === "Neon Wasteland") {

            const spike = new THREE.Mesh(

                spikeGeometry,

                neonMaterial

            );


            spike.position.y = 0.09;


            spike.scale.setScalar(

                0.8 + random() * 1.5

            );


            feature.add(spike);

        }


        // VOLCANIC EXPANSE

        else {

            const rock = new THREE.Mesh(

                rockGeometry,

                rockMaterial

            );


            rock.position.y = 0.035;


            rock.scale.setScalar(

                0.7 + random() * 1.6

            );


            feature.add(rock);


            if (random() > 0.65 && lavaMaterial) {

                const lavaCrystal = new THREE.Mesh(

                    spikeGeometry,

                    lavaMaterial

                );


                lavaCrystal.position.y = 0.08;

                lavaCrystal.scale.setScalar(0.65);

                feature.add(lavaCrystal);

            }

        }


        // Enable shadows

        feature.traverse(function(child) {

            if (!child.isMesh) return;


            child.castShadow = true;

            child.receiveShadow = true;

        });


        biomeFeatures.add(feature);

    }


    worldRoot.add(biomeFeatures);

}


// ========================================
// 24. CINEMATIC OUTER ATMOSPHERE
// ========================================

function updateOuterAtmosphere(colorHex) {

    if (!worldRoot) return;


    if (outerAtmosphere) {

        worldRoot.remove(outerAtmosphere);

        outerAtmosphere.geometry.dispose();

        outerAtmosphere.material.dispose();

        outerAtmosphere = null;

    }


    const glowGeometry = new THREE.SphereGeometry(

        1.78,

        QUALITY.cloudSegments,

        QUALITY.cloudSegments

    );


    const glowMaterial = new THREE.MeshBasicMaterial({

        color: colorHex,

        side: THREE.BackSide,

        transparent: true,

        opacity: 0.12,

        blending: THREE.AdditiveBlending,

        depthWrite: false

    });


    outerAtmosphere = new THREE.Mesh(

        glowGeometry,

        glowMaterial

    );


    outerAtmosphere.renderOrder = 3;

    worldRoot.add(outerAtmosphere);

}


// ========================================
// 25. WORLD PHOTOGRAPHY SYSTEM
// ========================================

export async function downloadWorldImage() {

    if (!renderer || !scene || !camera) {

        throw new Error(

            "World scene is not initialized."

        );

    }


    const width = 1600;

    const height = 1000;


    const renderTarget = new THREE.WebGLRenderTarget(

        width,

        height,

        {

            format: THREE.RGBAFormat,

            type: THREE.UnsignedByteType,

            depthBuffer: true

        }

    );


    renderTarget.texture.colorSpace = THREE.SRGBColorSpace;


    // Save renderer state

    const previousTarget = renderer.getRenderTarget();

    const previousAspect = camera.aspect;

    const previousBackground = scene.background;


    const previousClearColor = renderer.getClearColor(

        new THREE.Color()

    );


    const previousClearAlpha = renderer.getClearAlpha();


    const pixels = new Uint8Array(

        width * height * 4

    );


    try {

        camera.aspect = width / height;

        camera.updateProjectionMatrix();


        scene.background = new THREE.Color(0x090A0B);


        renderer.setRenderTarget(renderTarget);

        renderer.setClearColor(0x090A0B, 1);

        renderer.clear();


        if (controls) {

            controls.update();

        }


        renderer.render(scene, camera);


        renderer.readRenderTargetPixels(

            renderTarget,

            0,

            0,

            width,

            height,

            pixels

        );


    } finally {

        renderer.setRenderTarget(previousTarget);


        renderer.setClearColor(

            previousClearColor,

            previousClearAlpha

        );


        camera.aspect = previousAspect;

        camera.updateProjectionMatrix();

        scene.background = previousBackground;


        renderTarget.dispose();

        renderer.render(scene, camera);

    }


    // Create image canvas

    const imageCanvas = document.createElement("canvas");

    imageCanvas.width = width;

    imageCanvas.height = height;


    const context = imageCanvas.getContext("2d");


    if (!context) {

        throw new Error(

            "Unable to create image canvas."

        );

    }


    const imageData = context.createImageData(

        width,

        height

    );


    // Flip image vertically

    for (let y = 0; y < height; y++) {

        const sourceStart =

            (height - 1 - y) * width * 4;


        const destinationStart =

            y * width * 4;


        imageData.data.set(

            pixels.subarray(

                sourceStart,

                sourceStart + width * 4

            ),

            destinationStart

        );

    }


    context.putImageData(imageData, 0, 0);


    // Export PNG

    const imageBlob = await new Promise(function(resolve, reject) {

        imageCanvas.toBlob(function(blob) {

            if (blob) {

                resolve(blob);

            } else {

                reject(

                    new Error("Image export failed.")

                );

            }

        }, "image/png");

    });


    const imageURL = URL.createObjectURL(imageBlob);

    const downloadLink = document.createElement("a");


    downloadLink.href = imageURL;

    downloadLink.download = "WORLDFORM-World.png";


    document.body.appendChild(downloadLink);

    downloadLink.click();

    downloadLink.remove();


    setTimeout(function() {

        URL.revokeObjectURL(imageURL);

    }, 2000);

}