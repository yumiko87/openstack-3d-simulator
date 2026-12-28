import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useTopologyStore } from '../store/useTopologyStore';
import { useFlowStore } from '../store/useFlowStore';
import { computeStepCameraFrame } from './positionResolver';

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, size } = useThree();

  const graph = useTopologyStore((s) => s.graph);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const expandedGroups = useTopologyStore((s) => s.expandedGroups);
  const cameraTarget = useTopologyStore((s) => s.cameraTarget);
  const leftHudInsetPx = useTopologyStore((s) => s.leftHudInsetPx);

  const activeFlowId = useFlowStore((s) => s.activeFlowId);
  const currentStepIndex = useFlowStore((s) => s.currentStepIndex);
  const isFlowVisualActive = useFlowStore((s) => s.isFlowVisualActive);
  const isPlaying = useFlowStore((s) => s.isPlaying);
  const autoCamera = useFlowStore((s) => s.autoCamera);
  const getCurrentStep = useFlowStore((s) => s.getCurrentStep);

  const desiredPos = useRef<THREE.Vector3 | null>(null);
  const desiredLook = useRef<THREE.Vector3 | null>(null);

  // Explicit camera targets (presets, node search focus, scope switches)
  useEffect(() => {
    if (!cameraTarget) return;
    desiredPos.current = new THREE.Vector3(...cameraTarget.position);
    desiredLook.current = new THREE.Vector3(...cameraTarget.target);
  }, [cameraTarget]);

  // Dynamic Auto-Camera: center executing step in the open gap between left HUD & right panel
  useEffect(() => {
    if (!isFlowVisualActive || !autoCamera) return;
    const step = getCurrentStep();
    if (!step) return;

    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 44;
    const frame = computeStepCameraFrame(
      step,
      graph,
      viewMode,
      expandedGroups,
      fov,
      size.width,
      size.height,
      leftHudInsetPx
    );

    if (frame) {
      desiredPos.current = new THREE.Vector3(...frame.position);
      desiredLook.current = new THREE.Vector3(...frame.target);
    }
  }, [
    activeFlowId,
    currentStepIndex,
    isFlowVisualActive,
    isPlaying,
    autoCamera,
    graph,
    viewMode,
    expandedGroups,
    size.width,
    size.height,
    leftHudInsetPx,
    camera,
    getCurrentStep,
  ]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls || !desiredPos.current || !desiredLook.current) return;

    const alpha = Math.min(1, delta * 4.6);
    camera.position.lerp(desiredPos.current, alpha);
    controls.target.lerp(desiredLook.current, alpha);
    controls.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.08 &&
      controls.target.distanceTo(desiredLook.current) < 0.08
    ) {
      desiredPos.current = null;
      desiredLook.current = null;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.85}
      zoomSpeed={1.2}
      panSpeed={1.0}
      minDistance={5.5}
      maxDistance={120}
      maxPolarAngle={Math.PI * 0.88}
      onStart={() => {
        // User takes immediate manual control
        desiredPos.current = null;
        desiredLook.current = null;
      }}
    />
  );
}
