<template>
  <div ref="rootEl" class="sheet3d" :class="{ 'is-active': webglActive }">
    <img
      v-if="!webglActive"
      :src="posterSrc"
      :alt="alt || 'Roofing sheet profile'"
      class="sheet3d-poster"
      loading="lazy"
      decoding="async"
    />
    <div ref="canvasHost" class="sheet3d-canvas-host"></div>

    <template v-if="webglActive">
      <span class="sheet3d-badge">3D</span>
      <div class="sheet3d-controls" @pointerdown.stop @wheel.stop>
        <button type="button" aria-label="Zoom in" title="Zoom in" @click="zoomBy(0.82)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <button type="button" aria-label="Zoom out" title="Zoom out" @click="zoomBy(1.22)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <button
          type="button"
          :class="{ active: autoRotate }"
          :aria-label="autoRotate ? 'Pause auto rotation' : 'Start auto rotation'"
          :title="autoRotate ? 'Pause auto rotation' : 'Start auto rotation'"
          @click="toggleAutoRotate"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.34-5.66" />
            <path d="M20 4v4h-4" />
          </svg>
        </button>
        <button type="button" aria-label="Reset view" title="Reset view" @click="resetView">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 2.64-6.36" />
            <path d="M3 4v5h5" />
          </svg>
        </button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { normalizeProfileParams, buildProfileSection, getSurfaceAppearance, getSheetDimensions } from '../utils/roofingProfileGeometry'

const props = defineProps({
  profile: { type: Object, required: true },
  posterSrc: { type: String, default: '' },
  alt: { type: String, default: '' }
})

const rootEl = ref(null)
const canvasHost = ref(null)
const webglActive = ref(false)
const autoRotate = ref(true)

// Non-reactive scene handles
let THREE = null
let renderer = null
let scene = null
let camera = null
let controls = null
let mesh = null
let material = null
let observer = null
let resizeObserver = null
let rafId = 0
let needsRender = true
let baseDistance = 0
let currentGeometrySig = ''
let wantActive = false
let active = false
let initializing = false

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function geometrySignature(params) {
  return `${params.type}|${params.width}|${params.height}|${params.pitch}`
}

function disposeMesh() {
  if (mesh) {
    if (scene) scene.remove(mesh)
    mesh.geometry.dispose()
    mesh = null
  }
  if (material) {
    material.dispose()
    material = null
  }
}

function buildMesh() {
  if (!THREE || !scene) return
  const dims = getSheetDimensions(props.profile)
  const section = buildProfileSection(props.profile)
  const pts = section.points

  const shape = new THREE.Shape()
  shape.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y)
  for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(pts[i].x, pts[i].y - dims.thickness)
  shape.closePath()

  let geometry = new THREE.ExtrudeGeometry(shape, {
    depth: dims.length,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1
  })
  // Curved profiles (corrugated / glazed tile) look better with smooth vertex
  // normals; rib profiles keep flat faces so the ribs stay crisp.
  if (dims.type === 'corrugated' || dims.type === 'glazed_tile') {
    geometry = mergeBufferGeometries(geometry)
  }
  geometry.center()

  const appearance = getSurfaceAppearance(
    props.profile.current_surface || props.profile.surface,
    props.profile.current_color || props.profile.color
  )

  disposeMesh()
  material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(appearance.color),
    metalness: appearance.metalness,
    roughness: appearance.roughness,
    envMapIntensity: appearance.envMapIntensity
  })
  mesh = new THREE.Mesh(geometry, material)
  scene.add(mesh)
  currentGeometrySig = geometrySignature(section)
  needsRender = true
}

let mergeBufferGeometries = (geometry) => geometry

function updateMaterial() {
  if (!material || !THREE) return
  const a = getSurfaceAppearance(
    props.profile.current_surface || props.profile.surface,
    props.profile.current_color || props.profile.color
  )
  material.color.set(a.color)
  material.metalness = a.metalness
  material.roughness = a.roughness
  material.envMapIntensity = a.envMapIntensity
  material.needsUpdate = true
  needsRender = true
}

function resetView() {
  if (!camera || !controls || !mesh || !THREE) return
  mesh.geometry.computeBoundingSphere()
  const radius = mesh.geometry.boundingSphere?.radius || 500
  const fov = (camera.fov * Math.PI) / 180
  const fit = radius / Math.sin(fov / 2)
  const aspectFactor = camera.aspect && camera.aspect < 1 ? 1 / camera.aspect : 1
  baseDistance = fit * 0.92 * aspectFactor
  const dir = new THREE.Vector3(0.62, 0.78, 1.05).normalize()
  camera.position.copy(dir.multiplyScalar(baseDistance))
  controls.target.set(0, 0, 0)
  controls.update()
  needsRender = true
}

function zoomBy(factor) {
  if (!camera || !controls) return
  const offset = camera.position.clone().sub(controls.target)
  const nextLength = Math.min(baseDistance * 1.7, Math.max(baseDistance * 0.42, offset.length() * factor))
  offset.setLength(nextLength)
  camera.position.copy(controls.target).add(offset)
  controls.update()
  needsRender = true
}

function toggleAutoRotate() {
  autoRotate.value = !autoRotate.value
  if (controls) {
    controls.autoRotate = autoRotate.value
    needsRender = true
  }
}

function resize() {
  if (!renderer || !rootEl.value || !camera) return
  const w = rootEl.value.clientWidth
  const h = rootEl.value.clientHeight
  if (!w || !h) return
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  needsRender = true
}

function renderLoop() {
  if (!renderer) return
  rafId = requestAnimationFrame(renderLoop)
  if (document.hidden) return
  if (controls && controls.autoRotate) {
    controls.update()
    renderer.render(scene, camera)
  } else if (needsRender) {
    needsRender = false
    controls?.update()
    renderer.render(scene, camera)
  }
}

async function initScene() {
  const [threeModule, orbitModule, roomModule, utilsModule] = await Promise.all([
    import('three'),
    import('three/examples/jsm/controls/OrbitControls.js'),
    import('three/examples/jsm/environments/RoomEnvironment.js'),
    import('three/examples/jsm/utils/BufferGeometryUtils.js')
  ])
  THREE = threeModule
  const { OrbitControls } = orbitModule
  const { RoomEnvironment } = roomModule
  const { mergeVertices } = utilsModule

  mergeBufferGeometries = (geometry) => {
    try {
      const merged = mergeVertices(geometry, 1e-3)
      merged.computeVertexNormals()
      geometry.dispose()
      return merged
    } catch {
      return geometry
    }
  }

  const host = canvasHost.value
  if (!host) throw new Error('canvas host missing')
  while (host.firstChild) host.removeChild(host.firstChild)

  const canvas = document.createElement('canvas')
  canvas.className = 'sheet3d-canvas'
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', props.alt || '3D roofing sheet profile')
  host.appendChild(canvas)

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.outputColorSpace = THREE.SRGBColorSpace

  scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new RoomEnvironment()
  scene.environment = pmrem.fromScene(envScene, 0.04).texture
  pmrem.dispose()
  try { envScene.dispose?.() } catch { /* ignore */ }

  const hemi = new THREE.HemisphereLight(0xffffff, 0x9aa4b2, 0.45)
  scene.add(hemi)
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.0)
  keyLight.position.set(1, 2.2, 1.6)
  scene.add(keyLight)
  const rimLight = new THREE.DirectionalLight(0xbfd4ff, 0.7)
  rimLight.position.set(-1.5, 1.2, -1.4)
  scene.add(rimLight)

  camera = new THREE.PerspectiveCamera(32, 1, 1, 50000)
  controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.rotateSpeed = 0.85
  controls.autoRotate = autoRotate.value
  controls.autoRotateSpeed = 1.1
  controls.minPolarAngle = 0.12
  controls.maxPolarAngle = Math.PI * 0.495
  // On touch screens let vertical swipes scroll the page; horizontal swipes
  // still rotate the sheet.
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
    canvas.style.touchAction = 'pan-y'
  }

  buildMesh()
  resize()
  resetView()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(rootEl.value)
  }
  renderLoop()
}

function teardown() {
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (controls) {
    controls.dispose()
    controls = null
  }
  disposeMesh()
  if (scene) {
    try { scene.environment?.dispose?.() } catch { /* ignore */ }
    scene.clear?.()
    scene = null
  }
  if (renderer) {
    try {
      renderer.dispose()
      renderer.forceContextLoss?.()
    } catch { /* ignore */ }
    renderer = null
  }
  const host = canvasHost.value
  if (host) {
    while (host.firstChild) host.removeChild(host.firstChild)
  }
  camera = null
  THREE = null
  mergeBufferGeometries = (geometry) => geometry
  currentGeometrySig = ''
  needsRender = true
}

async function activate() {
  wantActive = true
  if (active || initializing) return
  initializing = true
  try {
    await initScene()
    if (!wantActive) {
      teardown()
      return
    }
    active = true
    webglActive.value = true
  } catch (e) {
    console.warn('[RoofingSheet3D] WebGL unavailable, keeping static image', e)
    teardown()
    active = false
    webglActive.value = false
  } finally {
    initializing = false
  }
}

function deactivate() {
  wantActive = false
  if (!active) return
  active = false
  teardown()
  webglActive.value = false
}

watch(
  () => [
    props.profile.profile_type,
    props.profile.effective_width,
    props.profile.rib_height,
    props.profile.pitch,
    props.profile.current_surface,
    props.profile.surface,
    props.profile.current_color,
    props.profile.color
  ],
  () => {
    if (!renderer || !scene) return
    const section = normalizeProfileParams(props.profile)
    const nextSig = geometrySignature(section)
    if (nextSig !== currentGeometrySig) {
      buildMesh()
      resetView()
    } else {
      updateMaterial()
    }
  }
)

onMounted(() => {
  autoRotate.value = !reducedMotion()
  if (typeof IntersectionObserver === 'undefined') {
    activate()
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0]
      if (!entry) return
      if (entry.isIntersecting) activate()
      else deactivate()
    },
    { rootMargin: '260px 0px' }
  )
  observer.observe(rootEl.value)
})

onBeforeUnmount(() => {
  if (observer) {
    observer.disconnect()
    observer = null
  }
  wantActive = false
  active = false
  teardown()
})
</script>

<style scoped>
.sheet3d {
  position: relative;
  width: 100%;
  height: 340px;
  display: flex;
  align-items: center;
  justify-content: center;
  user-select: none;
}
.sheet3d-poster {
  width: 100%;
  height: 100%;
  max-height: 320px;
  object-fit: contain;
  display: block;
}
.sheet3d-canvas-host {
  position: absolute;
  inset: 0;
}
.sheet3d-canvas-host :deep(canvas),
:deep(.sheet3d-canvas) {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: pan-y;
}
:deep(.sheet3d-canvas):active {
  cursor: grabbing;
}
.sheet3d-badge {
  position: absolute;
  top: 8px;
  left: 10px;
  z-index: 2;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #1e3a8a;
  background: rgba(219, 234, 254, 0.9);
  pointer-events: none;
}
.sheet3d-controls {
  position: absolute;
  right: 8px;
  bottom: 8px;
  z-index: 2;
  display: flex;
  gap: 4px;
}
.sheet3d-controls button {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.92);
  color: #334155;
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.sheet3d-controls button:hover {
  background: #fff;
  border-color: #2563eb;
  color: #2563eb;
}
.sheet3d-controls button.active {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
}
.sheet3d-controls svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media (max-width: 640px) {
  .sheet3d {
    height: 250px;
  }
}
</style>
