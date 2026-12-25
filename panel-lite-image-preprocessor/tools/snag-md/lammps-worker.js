/* SnAg Lab: real, single-threaded LAMMPS WebAssembly in a dedicated worker.
 * The bundled engine and this integration are distributed under GPL-2.0.
 * No arbitrary input scripts, native programs, remote compute or uploads.
 */
let busy = false;
let nativeModule;
let captured = [];

function finite(value, name, lo, hi) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi)
    throw new Error(`${name} 必须为 ${lo} 至 ${hi} 的有限数值。`);
  return value;
}

function fitMsd(times, msds, lengthToM, timeToS) {
  if (times.length !== msds.length || times.length < 6) throw new Error('MSD 采样点不足。');
  const start = Math.min(times.length - 3, Math.floor(times.length * .5));
  const xs = times.slice(start), ys = msds.slice(start), n = xs.length;
  const xm = xs.reduce((a, b) => a + b, 0) / n, ym = ys.reduce((a, b) => a + b, 0) / n;
  const xx = xs.reduce((a, x) => a + (x - xm) ** 2, 0);
  const slope = xs.reduce((a, x, i) => a + (x - xm) * (ys[i] - ym), 0) / xx;
  const intercept = ym - slope * xm;
  const yy = ys.reduce((a, y) => a + (y - ym) ** 2, 0);
  const residual = xs.reduce((a, x, i) => a + (ys[i] - (slope * x + intercept)) ** 2, 0);
  if (!(slope > 0) || !Number.isFinite(slope)) throw new Error('MSD 后段斜率非正，请增加采样时间或检查模型。');
  return {slope, intercept, r_squared: yy ? 1 - residual / yy : 0,
    diffusion: slope * lengthToM ** 2 / timeToS / 6,
    fit_start: xs[0], fit_end: xs.at(-1), samples: n,
    note: '单条轨迹后段自由截距线性拟合；R² 不代替重复采样、统计误差和扩散区间验证。'};
}

function inputScript(payload) {
  const profile = payload?.profile || 'snag-tracer-demo';
  if (!['snag-tracer-demo', 'lj-demo'].includes(profile)) throw new Error('未知 MD profile。');
  const steps = payload.steps ?? 5000;
  if (!Number.isInteger(steps) || steps < 1000 || steps > 50000) throw new Error('步数必须为 1000 至 50000 的整数。');
  if (profile === 'lj-demo') {
    const temperature = finite(payload.temperature ?? 1, 'LJ 温度', .5, 5);
    return {profile, timestep: .005, script: `units lj
atom_style atomic
boundary p p p
lattice fcc 0.80
region box block 0 5 0 5 0 5
create_box 1 box
create_atoms 1 box
mass 1 1.0
pair_style lj/cut 2.5
pair_coeff 1 1 1.0 1.0 2.5
velocity all create ${temperature} 947213 mom yes rot no dist gaussian
fix thermostat all nvt temp ${temperature} ${temperature} 0.5
timestep 0.005
thermo 100
run 1000
reset_timestep 0
compute displacement all msd com yes
fix output all ave/time 20 1 20 c_displacement[4] file msd.dat
run ${steps}
`};
  }
  const config = payload.model_config || {};
  const temperatureC = finite(config.temperature_c ?? 25, '温度 °C', -20, 120), temp = temperatureC + 273.15;
  const dSn = finite(config.d_sn_m2_s ?? 7e-10, 'Sn 扩散系数 m²/s', 1e-15, 1e-6);
  const dAg = finite(config.d_ag_m2_s ?? 1e-9, 'Ag 扩散系数 m²/s', 1e-15, 1e-6);
  const tauSn = dSn * 1e5 * 118.710 / (.00198720425864083 * temp * 4.184e-4);
  const tauAg = dAg * 1e5 * 107.868 / (.00198720425864083 * temp * 4.184e-4);
  const timestep = Math.min(1, Math.min(tauSn, tauAg) / 10);
  if (steps * timestep < 20 * Math.max(tauSn, tauAg)) throw new Error('采样时长不足以越过 Langevin 弹道区，请增加步数或检查 D 参数。');
  return {profile, timestep, temperatureC, script: `units real
atom_style atomic
boundary p p p
region box block 0 100 0 100 0 100 units box
create_box 2 box
create_atoms 1 random 512 18413 box
create_atoms 2 random 512 91873 box
mass 1 118.710
mass 2 107.868
group tin type 1
group silver type 2
pair_style zero 1.0
pair_coeff * *
velocity all create ${temp} 947213 mom yes rot no dist gaussian
fix integrate all nve
fix thermostat_sn tin langevin ${temp} ${temp} ${tauSn} 41231
fix thermostat_ag silver langevin ${temp} ${temp} ${tauAg} 88423
timestep ${timestep}
thermo 1000
run 2000
reset_timestep 0
compute msd_sn tin msd
compute msd_ag silver msd
fix output all ave/time 20 1 20 c_msd_sn[4] c_msd_ag[4] file msd.dat
run ${steps}
`};
}

async function loadEngine(id) {
  if (!nativeModule) {
    self.postMessage({id, progress: '正在加载浏览器 LAMMPS 引擎（约 11.8 MB，首次使用需要下载）…'});
    const {default: createModule} = await import('./vendor/lammps/lammps.js');
    nativeModule = await createModule({print: line => captured.push(String(line)), printErr: line => captured.push(String(line))});
  }
  return nativeModule;
}

async function run(payload, id) {
  const input = inputScript(payload), mod = await loadEngine(id);
  captured = [];
  const engine = new mod.LAMMPSWeb();
  const jobId = String(payload?.id ?? id ?? 'browser-job');
  let version;
  const packages = {};
  try {
    try {mod.FS.unlink('msd.dat');} catch (_) { /* no preceding job */ }
    engine.start();
    version = captured.find(line => line.includes('LAMMPS ('))?.match(/LAMMPS \(([^)]+)\)/)?.[1] || 'unknown (see engine log)';
    for (const name of ['MOLECULE', 'ELECTRODE', 'KOKKOS']) packages[name] = engine.hasPackage(name);
    self.postMessage({id, progress: 'LAMMPS WebAssembly 正在计算；可随时取消任务。'});
    mod.FS.writeFile('in.lammps', input.script);
    await engine.runScript(input.script);
    const error = engine.getLastErrorMessage();
    if (error) throw new Error(`${error} ${engine.getLastErrorInputLine()}`);
  } finally {
    engine.stop();
    engine.delete?.();
  }
  const text = mod.FS.readFile('msd.dat', {encoding: 'utf8'});
  const data = text.split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith('#')).map(line => line.trim().split(/\s+/).map(Number));
  if (data.some(row => row.some(value => !Number.isFinite(value) || value < 0))) throw new Error('LAMMPS 返回无效 MSD 数据。');
  const times = data.map(row => row[0] * input.timestep);
  const common = {engine: 'LAMMPS (WebAssembly)', engine_build: 'lammps.js 1.6.2 serial', version,
    profile: input.profile, packages, samples: data.length, msd: data, input_script: input.script,
    console: captured.slice(-160), location: 'browser-worker', single_threaded: true};
  if (input.profile === 'lj-demo') return {...common, validation_status: 'engine_demo_only',
    diffusion_lj: fitMsd(times, data.map(row => row[1]), 1, 1),
    note: '真实 LAMMPS WebAssembly 的 Lennard-Jones 无量纲流体引擎验证；D_LJ 不能代入 Sn/Ag 工艺。'};
  const fits = {sn: fitMsd(times, data.map(row => row[1]), 1e-10, 1e-15),
    ag: fitMsd(times, data.map(row => row[2]), 1e-10, 1e-15)};
  return {...common, validation_status: 'illustrative', fits,
    transport_package: {schema_version: 1, kind: 'snag-transport-parameters', parameters: {
      d_sn_m2_s: fits.sn.diffusion, d_ag_m2_s: fits.ag.diffusion}, metadata: {
      source: 'LAMMPS WebAssembly Sn/Ag Langevin tracer demonstration; friction set from input D',
      bath_id: 'DEMO-no-explicit-solvent', temperature_c: input.temperatureC,
      method: 'lammps-wasm-msd-langevin-demo', job_id: jobId},
      validation: {status: 'illustrative', reference: 'No electrolyte force field or electron transfer model; not experimentally calibrated.'}},
    note: '两类独立 Langevin 示踪粒子，等数量仅用于采样，不代表镀液浓度或合金成分。摩擦由输入 D 设定；输出验证真实 LAMMPS 的输运耦合，不能独立预测真实扩散系数或 Ag wt%。'};
}

self.onmessage = async event => {
  const {id, type, payload} = event.data || {};
  if (type !== 'run') return self.postMessage({id, error: '未知 LAMMPS worker 消息。'});
  if (busy) return self.postMessage({id, error: '已有 LAMMPS 任务运行，请等待或取消。'});
  busy = true;
  try {self.postMessage({id, result: await run(payload || {}, id)});}
  catch (error) {self.postMessage({id, error: String(error?.message || error)});}
  finally {busy = false;}
};
