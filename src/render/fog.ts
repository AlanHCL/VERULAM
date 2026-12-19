// Fog of war as a small per-tile texture sampled by the terrain material.
import { DataTexture, LinearFilter, MeshLambertMaterial, RedFormat, UnsignedByteType, Vector2 } from 'three';
import { Tile } from '../core';
import type { MapGrid } from '../core';

const UNSEEN = 60;
const REMEMBERED = 140;
const VISIBLE = 255;

export class Fog {
  readonly material: MeshLambertMaterial;
  private tex: DataTexture;
  private data: Uint8Array;
  private target: Uint8Array;
  private settled = false;
  /** Building footprints brighten as a whole. */
  private groups: number[][];

  constructor(map: MapGrid, groups: number[][]) {
    const n = map.width * map.height;
    this.groups = groups;
    this.data = new Uint8Array(n).fill(UNSEEN);
    this.target = new Uint8Array(n).fill(UNSEEN);
    this.tex = new DataTexture(this.data, map.width, map.height, RedFormat, UnsignedByteType);
    this.tex.magFilter = LinearFilter;
    this.tex.minFilter = LinearFilter;
    this.tex.needsUpdate = true;

    this.material = new MeshLambertMaterial({ vertexColors: true });
    const uniforms = { uFog: { value: this.tex }, uBoard: { value: new Vector2(map.width, map.height) } };
    this.material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      // Sample in board-local space so the board can later be scaled and moved (WebXR table mode).
      sh.vertexShader = `varying vec2 vBoard;\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 bp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          bp = instanceMatrix * bp;
        #endif
        vBoard = bp.xz;`,
      );
      sh.fragmentShader = `uniform sampler2D uFog;\nuniform vec2 uBoard;\nvarying vec2 vBoard;\n${sh.fragmentShader}`.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float fogAmount = texture2D(uFog, vBoard / uBoard).r;
        gl_FragColor.rgb = mix(vec3(0.012, 0.018, 0.022), gl_FragColor.rgb, fogAmount);`,
      );
    };
  }

  set(visible: Uint8Array, explored: ArrayLike<number>): void {
    for (let i = 0; i < this.target.length; i++) {
      this.target[i] = visible[i] ? VISIBLE : explored[i] ? REMEMBERED : UNSEEN;
    }
    for (const g of this.groups) {
      let m = REMEMBERED - 30;
      for (const i of g) m = Math.max(m, this.target[i]!);
      for (const i of g) this.target[i] = m;
    }
    this.settled = false;
  }

  update(dt: number): void {
    if (this.settled) return;
    const step = Math.max(1, Math.round(dt * 700));
    this.settled = true;
    for (let i = 0; i < this.data.length; i++) {
      const d = this.target[i]! - this.data[i]!;
      if (d === 0) continue;
      this.data[i]! += Math.sign(d) * Math.min(Math.abs(d), step);
      if (this.data[i] !== this.target[i]) this.settled = false;
    }
    this.tex.needsUpdate = true;
  }

  dispose(): void {
    this.tex.dispose();
    this.material.dispose();
  }
}

/** Connected groups of building tiles. */
export function buildingGroups(map: MapGrid): number[][] {
  if (map.buildings) {
    const { id, info } = map.buildings;
    return info.map((_, b) => id.flatMap((v, i) => (v === b ? [i] : [])));
  }
  const seen = new Set<number>();
  const out: number[][] = [];
  const solid = (i: number) => map.terrain.kind[i] === Tile.Impassable && map.blockHeight[i]! > 0;
  for (let i = 0; i < map.terrain.kind.length; i++) {
    if (seen.has(i) || !solid(i)) continue;
    const group = [i];
    seen.add(i);
    for (const c of group) {
      const x = c % map.width;
      const near = [c - map.width, c + map.width, x > 0 ? c - 1 : -1, x < map.width - 1 ? c + 1 : -1];
      for (const n of near) {
        if (n >= 0 && n < map.terrain.kind.length && !seen.has(n) && solid(n)) {
          seen.add(n);
          group.push(n);
        }
      }
    }
    out.push(group);
  }
  return out;
}
