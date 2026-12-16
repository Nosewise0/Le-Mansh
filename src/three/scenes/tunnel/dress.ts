import { Group, Mesh, type Data3DTexture, type Material, type MeshStandardMaterial } from "three";
import air from "@/content/air.json";
import type { CarModel } from "../../cars/models";

export type Show = {
  // visible from the nose to here (z)
  lit: { value: number };
  // gone from the nose to here (z)
  wiped: { value: number };
  pressure: { value: number };
  air: { value: Data3DTexture };
};

const float = (value: number) => `( ${value.toFixed(4)} )`;

// clones, the other sections use the same materials
export function dress(models: readonly CarModel[], show: Show) {
  const copies = new Map<Material, Material>();
  const copyOf = (original: Material) => {
    let copy = copies.get(original);
    if (copy) return copy;
    copy = original.clone();
    const solid = "metalness" in original;
    copy.customProgramCacheKey = () => `tunnel/${original.customProgramCacheKey()}`;
    copy.onBeforeCompile = (shader, renderer) => {
      original.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, { lit: show.lit, wiped: show.wiped, byPressure: show.pressure, air: show.air });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vIn;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvIn = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
precision highp sampler3D;
uniform float lit, wiped, byPressure;
uniform sampler3D air;
varying vec3 vIn;`,
        )
        .replace(
          "#include <clipping_planes_fragment>",
          "#include <clipping_planes_fragment>\nif ( vIn.z < lit || vIn.z > wiped ) discard;",
        );
      if (!solid) return;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
        vec3 clay = vec3( 1.0 );
        if ( byPressure > 0.0 ) {
          // sample just off the skin
          vec3 out1 = inverseTransformDirection( normal, viewMatrix );
          vec3 spot = vec3( vIn.x, abs( vIn.y ), vIn.z ) + out1 * vec3( 1.0, sign( vIn.y ), 1.0 ) * 0.05;
          vec3 cell = vec3( ${float(air.front)} - spot.z, abs( spot.x ), spot.y ) / ( ${float(air.cell)} * vec3( ${air.size.map((n) => n.toFixed(1)).join(", ")} ) );
          float press = ( texture( air, cell ).r * 255.0 - 160.0 ) / 64.0;
          vec3 tone = mix( vec3( 0.66, 0.655, 0.63 ), vec3( 0.01, 0.12, 0.85 ), smoothstep( 0.2, 0.8, -press ) );
          tone = mix( tone, vec3( 1.0, 0.008, 0.008 ), smoothstep( 0.1, 0.6, press ) );
          // contour lines
          float level = press / 0.16;
          float close = fwidth( level );
          float contour = ( 1.0 - smoothstep( 0.0, close * 1.1, abs( fract( level + 0.5 ) - 0.5 ) ) ) * smoothstep( 0.7, 0.2, close );
          tone *= 1.0 - 0.5 * contour;
          clay = tone;
          diffuseColor = mix( diffuseColor, vec4( tone, 1.0 ), byPressure );
          metalnessFactor *= 1.0 - byPressure;
          roughnessFactor = mix( roughnessFactor, 0.62, byPressure );
          totalEmissiveRadiance = mix( totalEmissiveRadiance, tone * 0.16, byPressure );
        }`,
        )
        .replace(
          "#include <opaque_fragment>",
          `if ( byPressure > 0.0 ) {
          // keep the shading, drop the blue light
          vec3 weigh = vec3( 0.3, 0.5, 0.2 );
          outgoingLight = mix( outgoingLight, clay * min( dot( outgoingLight, weigh ) / dot( clay, weigh ), 1.6 ), byPressure );
        }
        // glowing edge
        float edge = min( vIn.z - lit, wiped - vIn.z );
        outgoingLight += vec3( 0.35, 0.62, 1.0 ) * ( 2.6 * exp( -edge * 16.0 ) + 0.5 * exp( -edge * 2.6 ) );
        // fade the reflection
        if ( vIn.y < 0.0 ) outgoingLight *= exp( vIn.y * 0.9 );
        #include <opaque_fragment>`,
        );
    };
    copies.set(original, copy);
    return copy;
  };

  for (const { object } of models) {
    object.traverse((part) => {
      if (part instanceof Mesh) part.material = copyOf(part.material as Material);
    });
  }
  return {
    follow() {
      for (const [original, copy] of copies) {
        if (original.name !== "paint") continue;
        const [from, to] = [original as MeshStandardMaterial, copy as MeshStandardMaterial];
        to.color.copy(from.color);
        to.metalness = from.metalness;
      }
    },
    dispose() {
      for (const copy of copies.values()) copy.dispose();
    },
  };
}

export function reflect({ object }: CarModel) {
  const shadows: Mesh[] = [];
  object.traverse((part) => {
    if (part instanceof Mesh && part.name.endsWith("__shadow")) shadows.push(part);
  });
  for (const shadow of shadows) shadow.removeFromParent();
  const under = new Group();
  under.scale.y = -1;
  under.add(object);
  return under;
}
