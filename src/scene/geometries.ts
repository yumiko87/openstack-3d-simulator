import * as THREE from 'three';

/**
 * Shared singleton Three.js geometries scaled per instance/node
 * to minimize GPU memory allocations and buffer switches.
 */
export const UNIT_SPHERE_OUTER = new THREE.SphereGeometry(1, 14, 12);
export const UNIT_SPHERE_CORE = new THREE.SphereGeometry(1, 10, 8);
export const UNIT_SPHERE_WORKER = new THREE.SphereGeometry(1, 10, 8);
export const UNIT_SPHERE_WORKER_CORE = new THREE.SphereGeometry(1, 6, 6);
export const UNIT_TORUS_RING = new THREE.TorusGeometry(1, 0.042, 6, 28);
export const UNIT_ORBIT_RING = new THREE.TorusGeometry(1, 0.022, 5, 28);
export const UNIT_ORBIT_RING_HYBRID = new THREE.TorusGeometry(1, 0.034, 5, 28);
export const UNIT_ELECTRON_SPHERE = new THREE.SphereGeometry(0.115, 6, 6);
export const UNIT_RIPPLE_RING = new THREE.RingGeometry(1.05, 1.22, 24);

/**
 * No-op raycast handler for decorative meshes (halos, cores, rings, labels, lines)
 * so pointer hover/click only tests interactive outer bubble spheres.
 */
export const NOOP_RAYCAST = () => null;
