import { getBufferSize, qualityPresets } from "./quality";
import type { GraphicQuality } from "./quality";
import { fragmentShader, vertexShader } from "./spaceShader";

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;

  gl.deleteShader(shader);
  return null;
}

function link(gl: WebGLRenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexShader);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentShader);
  const program = gl.createProgram();

  if (program && vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }

  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);

  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program);
    return null;
  }

  return program;
}

export function createSpaceRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const program = link(gl);
  if (!program) return null;

  const triangle = gl.createBuffer();
  if (!triangle) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const resolution = gl.getUniformLocation(program, "uResolution");
  const camera = gl.getUniformLocation(program, "uCamera");
  const time = gl.getUniformLocation(program, "uTime");
  const octaves = gl.getUniformLocation(program, "uOctaves");
  const starDensity = gl.getUniformLocation(program, "uStarDensity");

  return {
    resize(width: number, height: number, pixelRatio: number, quality: GraphicQuality) {
      const size = getBufferSize(width, height, pixelRatio, quality);
      if (canvas.width !== size.width) canvas.width = size.width;
      if (canvas.height !== size.height) canvas.height = size.height;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resolution, canvas.width, canvas.height);
      gl.uniform1f(octaves, qualityPresets[quality].octaves);
      gl.uniform1f(starDensity, qualityPresets[quality].starDensity);
    },
    draw(seconds: number, cameraX: number, cameraY: number) {
      gl.uniform1f(time, seconds);
      gl.uniform2f(camera, cameraX, cameraY);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.disableVertexAttribArray(position);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.useProgram(null);
      gl.deleteBuffer(triangle);
      gl.deleteProgram(program);
    },
  };
}
