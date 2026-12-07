import fs from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';

const [src, dst, targetTris, err] = process.argv.slice(2);
const d = fs.readFileSync(src);
const jlen = d.readUInt32LE(12);
const json = JSON.parse(d.subarray(20, 20 + jlen).toString('utf8'));
const binStart = 20 + jlen + 8;
const bin = d.subarray(binStart, binStart + d.readUInt32LE(20 + jlen));

function view(a) {
  const bv = json.bufferViews[a.bufferView];
  return bin.subarray((bv.byteOffset || 0) + (a.byteOffset || 0), (bv.byteOffset || 0) + (a.byteOffset || 0) + bv.byteLength - (a.byteOffset || 0));
}
function pos(a) {
  const bv = json.bufferViews[a.bufferView];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 12;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) {
    out[i * 3] = bin.readFloatLE(off + i * stride);
    out[i * 3 + 1] = bin.readFloatLE(off + i * stride + 4);
    out[i * 3 + 2] = bin.readFloatLE(off + i * stride + 8);
  }
  return out;
}
await MeshoptSimplifier.ready;
const extra = [];
let before = 0, after = 0;
for (const m of json.meshes) {
  for (const p of m.primitives) {
    const ia = json.accessors[p.indices];
    const pa = json.accessors[p.attributes.POSITION];
    const raw = view(ia);
    const idx = ia.componentType === 5123
      ? new Uint32Array(new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + ia.count * 2)))
      : new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + ia.count * 4));
    before += idx.length / 3;
    const ratio = Math.min(1, Number(targetTris) / 49112);
    const [ni] = MeshoptSimplifier.simplify(idx, pos(pa), 3, Math.min(idx.length, Math.max(300, Math.floor((idx.length * ratio) / 3) * 3)), Number(err), []);
    const arr = new Uint32Array(ni);
    const buf = Buffer.from(arr.buffer);
    const pad = (4 - (buf.length % 4)) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: bin.length + extra.reduce((s, b) => s + b.length, 0), byteLength: buf.length });
    extra.push(buf, Buffer.alloc(pad));
    ia.bufferView = json.bufferViews.length - 1;
    ia.byteOffset = 0;
    ia.componentType = 5125;
    ia.count = arr.length;
    delete ia.min;
    delete ia.max;
    after += arr.length / 3;
  }
}
const newBin = Buffer.concat([bin, ...extra]);
let js = Buffer.from(JSON.stringify(json), 'utf8');
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const out = Buffer.alloc(12 + 8 + js.length + 8 + newBin.length);
out.write('glTF', 0);
out.writeUInt32LE(2, 4);
out.writeUInt32LE(out.length, 8);
out.writeUInt32LE(js.length, 12);
out.write('JSON', 16);
js.copy(out, 20);
out.writeUInt32LE(newBin.length, 20 + js.length);
out.write('BIN\0', 24 + js.length);
newBin.copy(out, 28 + js.length);
fs.writeFileSync(dst, out);
console.log(src, 'tris', before, '->', after, 'size', d.length, '->', out.length);
