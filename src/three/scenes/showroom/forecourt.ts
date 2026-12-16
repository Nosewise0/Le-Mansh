import {
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from "three";
import { GRAIN_GLSL, HALF, NOISE_GLSL, ONLY_MIRRORED, UNMIRRORED } from "./plan";

// blurred anyway, so low res is fine
const SHARE = 0.6;
const MAX_SIDE = 800;

// wet ground with a planar reflection
export function forecourt() {
  const target = new WebGLRenderTarget(4, 4, {
    type: HalfFloatType,
    colorSpace: SRGBColorSpace,
    // mipmaps for the blur
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  // same colour space as the canvas, or three.js swaps every shader twice a frame
  Object.assign(target, { isXRRenderTarget: true });
  const below = new PerspectiveCamera();
  below.layers.enable(ONLY_MIRRORED);
  const toPicture = new Matrix4();
  const uniforms = {
    picture: { value: target.texture },
    toPicture: { value: toPicture },
    pour: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `uniform mat4 toPicture;
varying vec3 vAt;
varying vec4 vPicture;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  vPicture = toPicture * at;
  gl_Position = projectionMatrix * viewMatrix * at;
}`,
    fragmentShader: `uniform sampler2D picture;
uniform float pour;
varying vec3 vAt;
varying vec4 vPicture;
${NOISE_GLSL}
void main() {
  vec2 p = vAt.xz;
  float inside = smoothstep( 0.1, -0.1, p.y ) * step( abs( p.x ), ${HALF.toFixed(1)} );
  vec3 eye = normalize( cameraPosition - vAt );

  vec2 slab = p / mix( 6.5, 4.0, inside ) + vec2( 0.5, 0.2 );
  vec2 gap = abs( fract( slab ) - 0.5 );
  vec2 fine = fwidth( slab );
  vec2 joint = smoothstep( vec2( 0.5 ) - fine * 1.2 - 0.002, vec2( 0.5 ), gap ) * clamp( 0.012 / fine, 0.0, 1.0 );
  float line = max( joint.x, joint.y );
  float tone = hash( floor( slab ) );

  // ripples
  float wet = smoothstep( 0.25, 0.75, noise( p * 0.23 + 7.0 ) * 0.7 + noise( p * 0.9 ) * 0.3 );
  float ripple = noise( vec2( p.x * 0.7, p.y * 3.1 ) ) + 0.5 * noise( vec2( p.x * 1.9, p.y * 8.0 ) ) - 0.75;
  vec2 uv = vPicture.xy / vPicture.w;
  uv.x += ripple * mix( 0.006, 0.002, inside );
  uv.y += ( noise( p * vec2( 2.0, 5.0 ) ) - 0.5 ) * 0.008;
  float smear = mix( 0.009, 0.004, wet );
  vec3 mirrored = vec3( 0.0 );
  float total = 0.0;
  for ( int i = 0; i < 6; i++ ) {
    float k = float( i ) / 2.5 - 1.0;
    float weight = 1.0 - 0.75 * abs( k );
    mirrored += pow( min( texture2D( picture, uv + vec2( 0.0, k * smear ), 0.6 ).rgb, vec3( 1.2 ) ), vec3( 2.2 ) ) * weight;
    total += weight;
  }
  mirrored /= total;

  float grazing = pow( 1.0 - max( eye.y, 0.0 ), 4.0 );
  float shine = mix( 0.2, 0.85, grazing ) * mix( 0.62, 1.0, wet ) * ( 1.0 - 0.75 * line );
  vec3 color = vec3( 0.0048, 0.0053, 0.0062 ) * ( 0.8 + 0.5 * tone + 0.4 * noise( p * 14.0 ) ) * ( 1.0 - 0.7 * line );
  color += inside * vec3( 0.02, 0.0195, 0.0185 ) * pour;
  color += mirrored * shine;

  float out1 = max( p.y, 0.0 );
  float wide = ${HALF.toFixed(1)} + out1 * 0.35;
  float pool = ( 1.0 - smoothstep( wide * 0.55, wide, abs( p.x ) ) ) * exp( -out1 * 0.1 ) * ( 1.0 - inside );
  color += vec3( 1.0, 0.95, 0.87 ) * pool * pour * 0.14 * ( 0.7 + 0.3 * wet );
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(220, 220), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.012;
  mesh.layers.set(UNMIRRORED);

  const eye = new Vector3();
  const ahead = new Vector3();
  function mirror(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    ahead.set(0, 0, -1).transformDirection(camera.matrixWorld);
    below.position.set(eye.x, -eye.y, eye.z);
    below.up.set(0, -1, 0);
    below.lookAt(eye.x + ahead.x, -eye.y - ahead.y, eye.z + ahead.z);
    below.updateMatrixWorld();
    below.projectionMatrix.copy(camera.projectionMatrix);
    below.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    toPicture
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(below.projectionMatrix)
      .multiply(below.matrixWorldInverse);
    renderer.setRenderTarget(target);
    renderer.render(scene, below);
    renderer.setRenderTarget(null);
  }

  return {
    mesh,
    pour: uniforms.pour,
    target,
    mirror,
    resize(width: number, height: number) {
      const scale = Math.min(SHARE, MAX_SIDE / Math.max(width, height));
      target.setSize(Math.ceil(width * scale), Math.ceil(height * scale));
    },
  };
}

