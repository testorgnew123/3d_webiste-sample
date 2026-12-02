"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { useShowroom } from "@/components/showroom/store";
import type { Layout, XY } from "@/lib/domain";

import {
  amenityProp,
  buildWall,
  flat,
  gateGeometry,
  H,
  instanceMatrices,
  lampGeometry,
  mergeAll,
  placeLamps,
  scatterTrees,
  siteSphere,
  treeGeometry,
  type Instance,
} from "./build";
import { SCENE } from "./palette";

function Instanced({ geometry, items, baseY }: { geometry: THREE.BufferGeometry; items: Instance[]; baseY: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    instanceMatrices(items, baseY).forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, baseY]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} frustumCulled={false}>
      <meshLambertMaterial vertexColors />
    </instancedMesh>
  );
}

export function Features({ layout, gates }: { layout: Layout; gates: XY[] }) {
  const flatView = useShowroom((s) => s.view === "2d");
  const g = useMemo(() => {
    const { center, radius } = siteSphere(layout);
    const green = [...layout.parks.map((p) => p.outer)];
    return {
      center,
      radius,
      site: flat(layout.boundary, [], H.site),
      roads: layout.roads.length ? mergeAll(layout.roads.map((r) => flat(r.outer, r.holes, H.road))) : null,
      parks: layout.parks.length ? mergeAll(layout.parks.map((p) => flat(p.outer, p.holes, H.park))) : null,
      amenityPads: layout.amenities.length ? mergeAll(layout.amenities.map((a) => flat(a.outer, a.holes, H.park))) : null,
      amenityProps: (() => {
        const props = layout.amenities.map((a) => amenityProp(a.kind, a.outer)).filter((x): x is THREE.BufferGeometry => !!x);
        return props.length ? mergeAll(props) : null;
      })(),
      wall: buildWall(layout.boundary),
      gates: gates.length ? mergeAll(gates.map((p) => gateGeometry(p, layout.boundary))) : null,
      tree: treeGeometry(),
      trees: scatterTrees(green),
      lamp: lampGeometry(),
      lamps: placeLamps(layout.plots),
    };
  }, [layout, gates]);

  return (
    <group>
      <mesh position={[g.center.x, H.ground, g.center.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[g.radius * 14, g.radius * 14]} />
        <meshLambertMaterial color={SCENE.ground} />
      </mesh>
      <mesh geometry={g.site}>
        <meshLambertMaterial color={SCENE.site} />
      </mesh>
      {g.roads && (
        <mesh geometry={g.roads}>
          <meshLambertMaterial color={SCENE.road} />
        </mesh>
      )}
      {g.parks && (
        <mesh geometry={g.parks}>
          <meshLambertMaterial color={SCENE.park} />
        </mesh>
      )}
      {g.amenityPads && (
        <mesh geometry={g.amenityPads}>
          <meshLambertMaterial color="#d9cdb4" />
        </mesh>
      )}
      <group visible={!flatView}>
        <mesh geometry={g.wall}>
          <meshLambertMaterial color={SCENE.wall} />
        </mesh>
        {g.amenityProps && (
          <mesh geometry={g.amenityProps}>
            <meshLambertMaterial vertexColors />
          </mesh>
        )}
        {g.gates && (
          <mesh geometry={g.gates}>
            <meshLambertMaterial vertexColors />
          </mesh>
        )}
        <Instanced geometry={g.tree} items={g.trees} baseY={H.park} />
        <Instanced geometry={g.lamp} items={g.lamps} baseY={H.road} />
      </group>
    </group>
  );
}
