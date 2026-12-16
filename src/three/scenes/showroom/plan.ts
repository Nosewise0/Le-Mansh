// metres, front wall at z = 0, visitor at +Z

export const HALF = 10;
export const SLOPE = 0.532;
export const RIDGE = 11.29;
export const roofAt = (x: number) => RIDGE - SLOPE * Math.abs(x);
export const ROOF_GLSL = `(${RIDGE.toFixed(3)} - ${SLOPE.toFixed(3)} * abs(x))`;

export const FRAME = { half: 10.9, eaves: 6.4, ridge: 12.2, depth: 1.4 };
export const WING = { height: 4.3, end: 75 };

export const FIRST_BAY = -13;
export const BAY_GAP = 8;
export const HALL_DEPTH = 68;
export const FIRST_RIB = -1.5;
export const RIB_GAP = 4;
export const bayOf = (place: number) => ({
  side: place % 2 === 0 ? 1 : -1,
  x: (place % 2 === 0 ? 1 : -1) * 5.6,
  z: FIRST_BAY - place * BAY_GAP,
});
export const BAY_YAW = 1.32;
export const BAY_WALL = { width: 8.4, height: 5.1, shift: -2.4 };

// layer the mirror skips
export const UNMIRRORED = 1;
// layer only the mirror sees
export const ONLY_MIRRORED = 2;

// noise, 0 to 1
export const NOISE_GLSL = `
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float noise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
}`;

// dither against banding
export const GRAIN_GLSL = `gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;`;
