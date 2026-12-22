// Escena 3D para portadas (estilo póster): piezas torneadas de vidrio, sin la posición del reto.
// caos: protagonista entre piezas del otro color flotando · ruta: protagonista y ruta de luz sobre el tablero · lluvia: protagonista en el tablero, piezas del otro color cayendo al fondo.
// La pieza protagonista y su color se eligen (puzzle.portada.pieza y .color); la colocación del resto sale de una semilla (id del puzzle).
import React, { useMemo } from 'react';
import { random } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ESCENAS = ['caos', 'ruta', 'lluvia'] as const;
export type Escena = (typeof ESCENAS)[number];
export const PIEZAS = ['rey', 'dama', 'torre', 'alfil', 'caballo'] as const;
export type Tipo = (typeof PIEZAS)[number] | 'peon';
export type Color = 'blancas' | 'negras';
type Acabado = 'obsidiana' | 'luz' | 'marfil'; // vidrio negro | blanco luminoso | blanco mate (para el fondo: no compite con la protagonista)

// perfil (radio, altura) del pie y el fuste; `h` = altura del cuello, `g` = grosor del fuste
const pie = (h: number, g = 0.15): [number, number][] => [
  [0, 0], [0.38, 0], [0.4, 0.05], [0.38, 0.1], [0.33, 0.12], [0.35, 0.16], [0.33, 0.2], [0.27, 0.23], [0.25, 0.3], [0.2, 0.38], [g + 0.02, h * 0.66], [g, h],
];
const collar = (h: number, r = 0.25): [number, number][] => [[r - 0.03, h + 0.02], [r, h + 0.05], [r - 0.03, h + 0.08], [r - 0.11, h + 0.1]];

const PERFIL: Record<Tipo, [number, number][]> = {
  rey: [...pie(0.95), ...collar(0.95), [0.15, 1.1], [0.2, 1.25], [0.25, 1.4], [0.24, 1.44], [0.17, 1.48], [0.08, 1.52], [0, 1.53]],
  dama: [...pie(0.85), ...collar(0.85), [0.14, 1.0], [0.19, 1.13], [0.26, 1.27], [0.24, 1.3], [0.17, 1.31], [0.1, 1.36], [0, 1.38]],
  alfil: [...pie(0.65, 0.13), ...collar(0.65, 0.22), [0.12, 0.78], [0.18, 0.88], [0.2, 0.98], [0.16, 1.1], [0.07, 1.21], [0, 1.24]],
  torre: [...pie(0.62, 0.2), [0.24, 0.66], [0.29, 0.7], [0.29, 0.9], [0.21, 0.9], [0.21, 0.82], [0, 0.82]],
  peon: [...pie(0.42, 0.12), ...collar(0.42, 0.2)],
  caballo: [[0, 0], [0.38, 0], [0.4, 0.05], [0.38, 0.1], [0.33, 0.12], [0.35, 0.16], [0.33, 0.2], [0.28, 0.23], [0.27, 0.28], [0.22, 0.33], [0, 0.35]],
};

// cabeza del caballo: silueta de perfil (mira a +x) extruida con canto redondo y afinada hacia el hocico
const cabezaCaballo = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.2, 0.26);
  s.bezierCurveTo(-0.36, 0.5, -0.36, 0.95, -0.1, 1.17); // crin
  s.lineTo(-0.06, 1.34); // oreja
  s.quadraticCurveTo(0.03, 1.28, 0.06, 1.17);
  s.bezierCurveTo(0.18, 1.12, 0.24, 1.0, 0.41, 0.84); // frente y hocico
  s.bezierCurveTo(0.47, 0.78, 0.44, 0.67, 0.36, 0.65);
  s.bezierCurveTo(0.28, 0.64, 0.25, 0.73, 0.14, 0.74); // boca y quijada
  s.bezierCurveTo(0.06, 0.74, 0.02, 0.7, 0.0, 0.66);
  s.bezierCurveTo(0.1, 0.56, 0.22, 0.44, 0.2, 0.26); // pecho
  const bruta = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.07, bevelOffset: -0.05, bevelSegments: 10, curveSegments: 28 });
  bruta.translate(0, 0, -0.06);
  bruta.deleteAttribute('uv');
  bruta.deleteAttribute('normal');
  const g = mergeVertices(bruta, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const hocico = THREE.MathUtils.smoothstep(x, 0.05, 0.42), oreja = THREE.MathUtils.smoothstep(y, 1.12, 1.36), base = 1 - THREE.MathUtils.smoothstep(y, 0.25, 0.7);
    p.setZ(i, p.getZ(i) * (1 - 0.35 * hocico * (1 - base)) * (1 - 0.45 * oreja) * (1 + 0.3 * base));
  }
  g.computeVertexNormals();
  return g;
};

// suaviza el perfil con una curva (cantos redondeados, como una pieza torneada de verdad)
const torno = (tipo: Tipo) => {
  const curva = new THREE.CatmullRomCurve3(PERFIL[tipo].map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const pts = curva.getPoints(tipo === 'torre' ? 60 : 220).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(tipo === 'torre' ? PERFIL.torre.map(([r, y]) => new THREE.Vector2(r, y)) : pts, 96);
};

const Material: React.FC<{ acabado: Acabado; brillo?: number }> = ({ acabado, brillo = 0.62 }) =>
  acabado === 'marfil' ? (
    <meshPhysicalMaterial color="#a8a8a8" roughness={0.4} clearcoat={0.5} clearcoatRoughness={0.25} envMapIntensity={0.4} />
  ) : acabado === 'luz' ? (
    <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={brillo} roughness={0.3} toneMapped={false} />
  ) : (
    // vidrio negro pulido
    <meshPhysicalMaterial color="#020203" roughness={0.04} metalness={0} ior={1.52} clearcoat={1} clearcoatRoughness={0.02} envMapIntensity={1.5} />
  );

const Pieza: React.FC<{ tipo: Tipo; acabado?: Acabado; pos?: [number, number, number]; rot?: [number, number, number]; escala?: number }> = ({ tipo, acabado = 'obsidiana', pos = [0, 0, 0], rot = [0, 0, 0], escala = 1 }) => {
  const geo = useMemo(() => torno(tipo), [tipo]);
  const cabeza = useMemo(() => (tipo === 'caballo' ? cabezaCaballo() : null), [tipo]);
  const mat = <Material acabado={acabado} brillo={cabeza ? 0.3 : undefined} />; // la cara plana del caballo se quema con el brillo normal
  return (
    <group position={pos} rotation={rot} scale={escala}>
      <mesh geometry={geo} castShadow receiveShadow>{mat}</mesh>
      {tipo === 'rey' && (
        <>
          <mesh position={[0, 1.67, 0]} castShadow><boxGeometry args={[0.085, 0.3, 0.085]} />{mat}</mesh>
          <mesh position={[0, 1.7, 0]} castShadow><boxGeometry args={[0.23, 0.085, 0.085]} />{mat}</mesh>
        </>
      )}
      {tipo === 'dama' && (
        <>
          {Array.from({ length: 8 }, (_, i) => (
            <mesh key={i} position={[Math.cos((i * Math.PI) / 4) * 0.24, 1.32, Math.sin((i * Math.PI) / 4) * 0.24]} castShadow><sphereGeometry args={[0.048, 24, 24]} />{mat}</mesh>
          ))}
          <mesh position={[0, 1.43, 0]} castShadow><sphereGeometry args={[0.07, 32, 32]} />{mat}</mesh>
        </>
      )}
      {tipo === 'alfil' && <mesh position={[0, 1.28, 0]} castShadow><sphereGeometry args={[0.055, 24, 24]} />{mat}</mesh>}
      {tipo === 'torre' &&
        Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} position={[Math.cos((i * Math.PI) / 3) * 0.25, 0.95, Math.sin((i * Math.PI) / 3) * 0.25]} rotation={[0, -(i * Math.PI) / 3, 0]} castShadow><boxGeometry args={[0.085, 0.12, 0.16]} />{mat}</mesh>
        ))}
      {cabeza && (
        <>
          <mesh geometry={cabeza} castShadow receiveShadow>{mat}</mesh>
          {[1, -1].map((l) => <mesh key={l} position={[0.12, 1.0, 0.125 * l]} scale={[1.25, 1, 0.7]} rotation={[0, 0, -0.5]}><sphereGeometry args={[0.036, 24, 24]} /><Material acabado={acabado === 'obsidiana' ? 'marfil' : 'obsidiana'} /></mesh>)}
        </>
      )}
      {tipo === 'peon' && <mesh position={[0, 0.66, 0]} castShadow><sphereGeometry args={[0.17, 48, 48]} />{mat}</mesh>}
    </group>
  );
};

// tablero de vidrio: losas gruesas con canto biselado, negras espejo y grises esmeriladas
const Tablero: React.FC<{ oscuro?: boolean }> = ({ oscuro }) => {
  const losa = useMemo(() => new RoundedBoxGeometry(0.97, 0.3, 0.97, 4, 0.035), []);
  return (
    <group>
      {Array.from({ length: 64 }, (_, i) => {
        const x = i % 8, z = Math.floor(i / 8), negra = (x + z) % 2 === 1;
        return (
          <mesh key={i} geometry={losa} position={[x - 3.5, -0.15, z - 3.5]} receiveShadow>
            <meshPhysicalMaterial color={negra ? '#020202' : oscuro ? '#0d0d0e' : '#4a4b4e'} roughness={negra ? 0.05 : 0.3} clearcoat={1} clearcoatRoughness={negra ? 0.03 : 0.25} envMapIntensity={negra ? 1 : 0.4} />
          </mesh>
        );
      })}
      <mesh position={[0, -0.36, 0]}><boxGeometry args={[8.3, 0.12, 8.3]} /><meshStandardMaterial color="#000" roughness={0.4} /></mesh>
    </group>
  );
};

// estudio fotográfico por código: sala negra con paneles de luz (softbox). Da los brillos nítidos del vidrio.
const Entorno: React.FC<{ m: number }> = ({ m }) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useMemo(() => {
    const sala = new THREE.Scene();
    sala.background = new THREE.Color('#000');
    const panel = (w: number, h: number, pos: [number, number, number], fuerza: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(fuerza), side: THREE.DoubleSide }));
      mesh.position.set(...pos);
      mesh.lookAt(0, 0.8, 0);
      sala.add(mesh);
    };
    panel(7, 7, [0, 9, 0], 5); // cenital grande
    panel(2.2, 9, [-8 * m, 3, -5], 14); // tira de contraluz
    panel(1.6, 8, [9 * m, 3, -1], 9); // tira lateral
    panel(4, 2.5, [3 * m, 2, 9], 1.6); // relleno frontal
    panel(10, 1, [0, 1.2, -10], 0.25); // línea de horizonte al fondo
    const pmrem = new THREE.PMREMGenerator(gl);
    scene.environment = pmrem.fromScene(sala, 0.015).texture;
    scene.environmentIntensity = 1;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.1;
  }, [gl, scene, m]);
  return null;
};

const Camara: React.FC<{ pos: [number, number, number]; mira: [number, number, number]; fov: number }> = ({ pos, mira, fov }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  camera.position.set(...pos);
  camera.fov = fov;
  camera.lookAt(...mira);
  camera.updateProjectionMatrix();
  return null;
};

const TODAS: Tipo[] = ['peon', 'peon', 'torre', 'alfil', 'dama', 'peon', 'alfil', 'torre']; // sin caballo: así no cambian las portadas ya hechas

// piezas flotando y girando; `caja` = [ancho, alto, zCerca, zLejos], `hueco` = radio libre alrededor del centro
const Flotando: React.FC<{ semilla: string; acabado: Acabado; n: number; caja: [number, number, number, number]; centro?: [number, number]; hueco?: number; techo?: number }> = ({ semilla, acabado, n, caja, centro = [0, 0], hueco = 0, techo }) => (
  <>
    {Array.from({ length: n }, (_, i) => {
      // `techo`: altura máxima en pantalla (cámara en z=10) para dejar libre la zona del titular; reintenta hasta cumplir
      let x = 0, y = 0, z = 0, r = (k: string) => random(semilla + k + i);
      for (let intento = 0; intento < 40; intento++) {
        r = (k: string) => random(semilla + k + i + '/' + intento);
        x = (r('x') - 0.5) * caja[0]; y = (r('y') - 0.5) * caja[1];
        const d = Math.hypot(x, y);
        if (d < hueco) { x = (x / (d || 1)) * hueco; y = (y / (d || 1)) * hueco; }
        z = caja[2] + r('z') * (caja[3] - caja[2]);
        if (techo === undefined || ((centro[1] + y + 0.9) * 10) / (10 - z) < techo) break;
      }
      return <Pieza key={i} acabado={acabado} tipo={TODAS[Math.floor(r('t') * TODAS.length)]} pos={[centro[0] + x, centro[1] + y, z]} rot={[r('a') * 6.28, r('b') * 6.28, r('c') * 6.28]} escala={0.75 + r('s') * 0.7} />;
    })}
  </>
);

// ruta de luz sobre el tablero: tramos + nodos
const Ruta: React.FC<{ puntos: [number, number][] }> = ({ puntos }) => {
  const luz = <meshBasicMaterial color={[1.7, 1.7, 1.7]} toneMapped={false} />;
  return (
    <group position={[0, 0.012, 0]}>
      {puntos.slice(1).map(([x, z], i) => {
        const [x0, z0] = puntos[i];
        const largo = Math.hypot(x - x0, z - z0);
        return <mesh key={i} position={[(x + x0) / 2, 0, (z + z0) / 2]} rotation={[0, -Math.atan2(z - z0, x - x0), 0]}><boxGeometry args={[largo, 0.012, 0.045]} />{luz}</mesh>;
      })}
      {puntos.map(([x, z], i) => {
        const fin = i === puntos.length - 1;
        return (
          <group key={'n' + i} position={[x, 0, z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[fin ? 0.2 : 0.1, fin ? 0.27 : 0.16, 48]} />{luz}</mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}><circleGeometry args={[fin ? 0.2 : 0.1, 48]} /><meshBasicMaterial color="#000" /></mesh>
          </group>
        );
      })}
    </group>
  );
};

// resplandor detrás de la protagonista negra: sin él se pierde sobre el fondo
const Halo: React.FC<{ pos: [number, number, number]; lado: number }> = ({ pos, lado }) => {
  const mapa = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(256, 256, 0, 256, 256, 256);
    for (const [k, v] of [[0, 235], [0.3, 190], [0.55, 95], [0.8, 25], [1, 0]]) g.addColorStop(k, `rgb(${v},${v},${v})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return <mesh position={pos}><planeGeometry args={[lado, lado]} /><meshBasicMaterial map={mapa} blending={THREE.AdditiveBlending} transparent depthWrite={false} /></mesh>;
};

// las piezas bajas se agrandan para llenar el mismo hueco que el rey
const TALLA: Record<Tipo, number> = { rey: 1, dama: 1.15, alfil: 1.25, caballo: 1.25, torre: 1.4, peon: 1.5 };

export const Escena3D: React.FC<{ escena: Escena; giro: number; semilla: string; pieza: Tipo; color: Color }> = ({ escena, giro, semilla, pieza, color }) => {
  // `giro` (±1) refleja la escena en X; `semilla` decide las posiciones
  const m = giro;
  const blanca = color === 'blancas';
  const heroe: Acabado = blanca ? 'luz' : 'obsidiana';
  const resto: Acabado = blanca ? 'obsidiana' : 'marfil';
  return (
    <ThreeCanvas width={1080} height={1920} shadows gl={{ antialias: true }} style={{ background: '#000' }}>
      <Entorno m={m} />
      <group scale={[m, 1, 1]}>
        {escena === 'caos' && (
          <>
            <Camara pos={[0, 0, 10]} mira={[0, 0, 0]} fov={36} />
            {blanca ? <pointLight position={pieza === 'caballo' ? [-1.6, 0.8, 2.2] : [0, -0.3, 1.2]} intensity={16} decay={2} /> : <Halo pos={[0.15, -0.75, -1.6]} lado={7.2} />}
            <Pieza tipo={pieza} acabado={heroe} pos={[0.45, pieza === 'rey' ? -1.75 : -1.6, 0]} rot={[0.15, 0.4, 0.32]} escala={1.6 * TALLA[pieza]} />
            <Flotando semilla={semilla} acabado={resto} n={22} caja={[5.2, 7.5, -5, 3.5]} centro={[0, -0.4]} hueco={1.25} techo={0.75} />
          </>
        )}
        {escena === 'ruta' && (
          <>
            <fog attach="fog" args={['#000', 7, 15]} />
            <Camara pos={[1.9, 2.5, 8.2]} mira={[0.3, 1.35, 0]} fov={36} />
            <directionalLight position={[-5, 6, -5]} intensity={1.6} castShadow shadow-mapSize={[4096, 4096]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-0.0004} />
            <pointLight position={[0.1, 0.3, 1.2]} intensity={2.5} />
            <pointLight position={[1, 0.3, 1.7]} intensity={1.5} />
            <Tablero oscuro />
            <Pieza tipo={pieza} acabado={heroe} pos={[-0.4, 0, 0.5]} escala={pieza === 'rey' ? 1.12 : 1.3} />
            {!blanca && <Halo pos={[-1, 0.85, -2.4]} lado={4} />}
            <Ruta puntos={[[-0.05, 1.0], [0.9, 1.7], [1.5, 0.5], [0.5, -0.5], [1.5, -2.5]]} />
          </>
        )}
        {escena === 'lluvia' && (
          <>
            <fog attach="fog" args={['#000', 8, 19]} />
            <Camara pos={[1.4, 1.5, 8.6]} mira={[0.3, 1.5, 0]} fov={36} />
            <directionalLight position={[-4, 7, -6]} intensity={1.4} castShadow shadow-mapSize={[4096, 4096]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-0.0004} />
            {blanca ? <pointLight position={pieza === 'caballo' ? [-0.8, 1.8, 2.4] : [0.5, 1.2, 1.6]} intensity={3} /> : <Halo pos={[0.4, 1.1, -2.2]} lado={5} />}
            <Tablero oscuro />
            <Pieza tipo={pieza} acabado={heroe} pos={[0.5, 0, 0.5]} escala={pieza === 'rey' ? 1.15 : 1.35} />
            <mesh position={[1.5, 0.004, 0.5]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.9, 0.9]} /><meshBasicMaterial color={[1.25, 1.25, 1.25]} toneMapped={false} /></mesh>
            <Flotando semilla={semilla} acabado={resto} n={26} caja={[8, 5.5, -7, -1]} centro={[0.3, 4.6]} />
          </>
        )}
      </group>
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.92} luminanceSmoothing={0.1} intensity={0.32} radius={0.6} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </ThreeCanvas>
  );
};
