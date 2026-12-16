// Runs inside the page, so no outside references.
// Returns per cell: three speeds, density, speed squared.
export async function flow({ size: [NX, NY, NZ], wind, steps, keepFrom, keepEvery }, car) {
  const THINNESS = 0.0015;
  const SMALL_SWIRLS = 0.02;

  // 19 directions, four per texture
  const C = [];
  for (let z = -1; z <= 1; z++)
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 3) C.push([x, y, z]);
  const W = C.map((c) => [1 / 3, 1 / 18, 1 / 36][c[0] ** 2 + c[1] ** 2 + c[2] ** 2]);
  const find = (x, y, z) => C.findIndex((c) => c[0] === x && c[1] === y && c[2] === z);
  const PICTURES = 5;
  const num = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
  const each = (write) => C.map((c, q) => write(c, q)).join("\n");
  const slot = (q) => `f${q >> 2}, cellOf( p`;
  const part = (q) => "xyzw"[q % 4];

  // layers side by side in one texture
  const ACROSS = 8;
  const [WIDE, HIGH] = [NX * ACROSS, NY * Math.ceil(NZ / ACROSS)];
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { powerPreference: "high-performance" });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw new Error("No float pictures here.");

  const head = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform sampler2D f0, f1, f2, f3, f4;
uniform usampler2D car;
const ivec3 SIZE = ivec3( ${NX}, ${NY}, ${NZ} );
ivec2 cellOf( ivec3 p ) { return ivec2( p.x + SIZE.x * ( p.z % ${ACROSS} ), p.y + SIZE.y * ( p.z / ${ACROSS} ) ); }
ivec3 place() { ivec2 at = ivec2( gl_FragCoord.xy ); return ivec3( at.x % SIZE.x, at.y % SIZE.y, at.x / SIZE.x + ${ACROSS} * ( at.y / SIZE.y ) ); }
float calm( float w, vec3 c, vec3 u, float rho ) { float cu = 3.0 * dot( c, u ); return w * rho * ( 1.0 + cu + 0.5 * cu * cu - 1.5 * dot( u, u ) ); }
`;
  const vec = (c) => `vec3( ${c.map(num).join(", ")} )`;
  const moments = `
  float rho = ${C.map((_, q) => `n[${q}]`).join(" + ")};
  vec3 u = ( ${C.map((c, q) => [c, q]).filter(([c]) => c.some(Boolean)).map(([c, q]) => `${vec(c)} * n[${q}]`).join(" + ")} ) / rho;`;

  const step = program(`${head}
${Array.from({ length: PICTURES }, (_, i) => `layout( location = ${i} ) out vec4 g${i};`).join("\n")}
void main() {
  ivec3 p = place();
  if ( p.z >= SIZE.z ) discard;
  bool inlet = p.x == 0, outlet = p.x == SIZE.x - 1;
  uint kind = texelFetch( car, cellOf( p ), 0 ).r;
  if ( inlet || kind == 1u ) {
    vec3 u0 = vec3( inlet ? ${num(wind)} : 0.0, 0.0, 0.0 );
    ${Array.from({ length: PICTURES }, (_, i) => `g${i} = vec4( ${[0, 1, 2, 3].map((k) => (C[i * 4 + k] ? `calm( ${num(W[i * 4 + k])}, ${vec(C[i * 4 + k])}, u0, 1.0 )` : "0.0")).join(", ")} );`).join("\n")}
    return;
  }
  float n[ 19 ];
  if ( kind == 0u && !outlet ) {
    ${each((c, q) => `n[${q}] = texelFetch( ${slot(q)} - ivec3( ${c.join(", ")} ) ), 0 ).${part(q)};`)}
  } else if ( outlet ) {
    ${each((_, q) => `n[${q}] = texelFetch( ${slot(q)} - ivec3( 1, 0, 0 ) ), 0 ).${part(q)};`)}
  } else {
    ivec3 from; bool side, top;
    ${each(([x, y, z], q) => {
      const own = (k) => `texelFetch( ${slot(k)} ), 0 ).${part(k)}`;
      const there = (k) => `texelFetch( f${k >> 2}, cellOf( from ), 0 ).${part(k)}`;
      const back = find(-x, -y, -z);
      // mirrors: middle, far side, ceiling, floor
      return `from = p - ivec3( ${x}, ${y}, ${z} );
    side = from.y < 0 || from.y >= SIZE.y; top = from.z < 0 || from.z >= SIZE.z;
    if ( side ) from.y = p.y;
    if ( top ) from.z = p.z;
    if ( texelFetch( car, cellOf( from ), 0 ).r == 1u ) n[${q}] = ${own(back)};
    else n[${q}] = side ? ( top ? ${there(find(x, -y, -z))} : ${there(find(x, -y, z))} ) : ( top ? ${there(find(x, y, -z))} : ${there(q)} );`;
    })}
  }
  ${moments}
  if ( outlet ) rho = 1.0;
  float e[ 19 ];
  vec3 same = vec3( 0.0 ), cross = vec3( 0.0 );
  float off;
  ${each((c, q) => `e[${q}] = calm( ${num(W[q])}, ${vec(c)}, u, rho ); off = n[${q}] - e[${q}]; same += off * ${vec(c.map((v) => v * v))}; cross += off * ${vec([c[0] * c[1], c[0] * c[2], c[1] * c[2]])};`)}
  float strain = sqrt( dot( same, same ) + 2.0 * dot( cross, cross ) );
  const float tau0 = ${num(0.5 + 3 * THINNESS)};
  float tau = outlet ? 1.0 : 0.5 * ( tau0 + sqrt( tau0 * tau0 + ${num(18 * Math.SQRT2 * SMALL_SWIRLS)} * strain / rho ) );
  float keep = ( 1.0 - 1.0 / tau ) * 4.5, third = ( same.x + same.y + same.z ) / 3.0;
  ${Array.from({ length: PICTURES }, (_, i) =>
    `g${i} = vec4( ${[0, 1, 2, 3]
      .map((k) => {
        const q = i * 4 + k;
        const c = C[q];
        if (!c) return "0.0";
        return `e[${q}] + keep * ${num(W[q])} * ( dot( same, ${vec(c.map((v) => v * v))} ) + 2.0 * dot( cross, ${vec([c[0] * c[1], c[0] * c[2], c[1] * c[2]])} ) - third )`;
      })
      .join(", ")} );`,
  ).join("\n")}
}`);

  const add = program(`${head}
uniform sampler2D sum0, sum1;
layout( location = 0 ) out vec4 s0;
layout( location = 1 ) out vec4 s1;
void main() {
  ivec2 at = ivec2( gl_FragCoord.xy );
  float n[ 19 ];
  ${each((_, q) => `n[${q}] = texelFetch( f${q >> 2}, at, 0 ).${part(q)};`)}
  ${moments}
  s0 = texelFetch( sum0, at, 0 ) + vec4( u, rho );
  s1 = texelFetch( sum1, at, 0 ) + vec4( dot( u, u ), 0.0, 0.0, 0.0 );
}`);

  const first = program(`${head}
${Array.from({ length: PICTURES }, (_, i) => `layout( location = ${i} ) out vec4 g${i};`).join("\n")}
void main() {
  vec3 u0 = vec3( ${num(wind)}, 0.0, 0.0 );
  ${Array.from({ length: PICTURES }, (_, i) => `g${i} = vec4( ${[0, 1, 2, 3].map((k) => (C[i * 4 + k] ? `calm( ${num(W[i * 4 + k])}, ${vec(C[i * 4 + k])}, u0, 1.0 )` : "0.0")).join(", ")} );`).join("\n")}
}`);

  // 1 = car, 2 = next to the car or an edge
  const bytes = Uint8Array.from(atob(car), (c) => c.charCodeAt(0));
  const kinds = new Uint8Array(WIDE * HIGH);
  const at = (x, y, z) => x + NX * (y + NY * z);
  for (let z = 0; z < NZ; z++)
    for (let y = 0; y < NY; y++)
      for (let x = 0; x < NX; x++) {
        let kind = bytes[at(x, y, z)];
        if (!kind) {
          const edge = y === 0 || z === 0 || y === NY - 1 || z === NZ - 1;
          const touches = () =>
            C.some(([a, b, c]) => x + a >= 0 && x + a < NX && bytes[at(x + a, y + b, z + c)]);
          if (edge || touches()) kind = 2;
        }
        kinds[x + NX * (z % ACROSS) + WIDE * (y + NY * Math.floor(z / ACROSS))] = kind;
      }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const carPicture = picture(gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, kinds);
  const set = (count) => {
    const pictures = Array.from({ length: count }, () => picture(gl.RGBA32F, gl.RGBA, gl.FLOAT, null));
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    pictures.forEach((p, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, p, 0));
    gl.drawBuffers(pictures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("No room for the air.");
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    return { pictures, frame };
  };
  let air = [set(PICTURES), set(PICTURES)];
  let sums = [set(2), set(2)];
  gl.viewport(0, 0, WIDE, HIGH);
  gl.bindVertexArray(gl.createVertexArray());
  for (const { frame } of air) draw(first, frame, {});
  const named = ({ pictures }, name) => Object.fromEntries(pictures.map((p, i) => [name + i, p]));
  const began = performance.now();
  for (let i = 0; i < steps; i++) {
    draw(step, air[1].frame, { ...named(air[0], "f"), car: carPicture });
    air = [air[1], air[0]];
    if (i >= keepFrom && i % keepEvery === 0) {
      draw(add, sums[1].frame, { ...named(air[0], "f"), ...named(sums[0], "sum") });
      sums = [sums[1], sums[0]];
    }
    // give the screen a turn
    if (i % 10 === 9) {
      const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      while (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 2));
      gl.deleteSync(done);
    }
    if (i % 1000 === 999) console.log(i + 1, "steps", ((performance.now() - began) / 1000).toFixed(), "s");
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, sums[0].frame);
  const read = [0, 1].map((i) => {
    const out = new Float32Array(WIDE * HIGH * 4);
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
    gl.readPixels(0, 0, WIDE, HIGH, gl.RGBA, gl.FLOAT, out);
    return out;
  });
  const N = NX * NY * NZ;
  const result = new Float32Array(N * 5);
  for (let z = 0; z < NZ; z++)
    for (let y = 0; y < NY; y++)
      for (let x = 0; x < NX; x++) {
        const from = 4 * (x + NX * (z % ACROSS) + WIDE * (y + NY * Math.floor(z / ACROSS)));
        const to = at(x, y, z);
        for (let k = 0; k < 5; k++) result[k * N + to] = read[k >> 2][from + (k % 4)];
      }
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const raw = new Uint8Array(result.buffer);
  let text = "";
  for (let i = 0; i < raw.length; i += 24576) text += btoa(String.fromCharCode(...raw.subarray(i, i + 24576)));
  return text;

  function picture(inside, format, type, data) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, WIDE, HIGH, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return made;
  }
  function program(source) {
    const made = gl.createProgram();
    const corner = `#version 300 es
void main() { gl_Position = vec4( vec2( gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0 ), 0.0, 1.0 ); }`;
    for (const [type, text] of [[gl.VERTEX_SHADER, corner], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made));
    return made;
  }
  function draw(how, frame, inputs) {
    gl.useProgram(how);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    Object.entries(inputs).forEach(([name, input], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.uniform1i(gl.getUniformLocation(how, name), i);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
