import { ItemStack, system, world } from '@minecraft/server';
import { ITEMS } from './data.js';
import { fuelOf, setFuel, testDrive } from './boat.js';
import { mountFaced, mountMotor, mountPropeller, partOf, placeEngine } from './place.js';
import { moor, startRaft } from './raft.js';
import { BIG_WHEEL_ID, ENGINE_ID, LOG, NS, PROPELLER_ID, WHEEL_ID } from './util.js';

const at = (ticks, fn) => new Promise((resolve) => system.runTimeout(() => { try { fn(); } catch (e) { console.warn(`${LOG} selftest ${e}`); } resolve(); }, ticks));

/**
 * Used by tools/bds-test.sh: checks that every motorboat and item exists, then drives a
 * motorboat across a pond, sends a raft (with a chest on it) forward and round a corner, and
 * sails a ship of more than 256 blocks with an inboard engine, casts off a stone raft with an
 * overhanging deck, drives a platform on wheels up and down a step, and a car with a V8 on
 * oversize wheels up a step of two blocks.
 * Message = space-separated expected entity ids.
 */
export async function selfTest(message) {
  const expected = message.split(/\s+/).filter(Boolean);
  const dim = world.getDimension('overworld');
  const problems = [];
  const counts = {};
  for (const e of dim.getEntities()) if (e.typeId.startsWith(`${NS}:`)) counts[e.typeId] = (counts[e.typeId] ?? 0) + 1;
  for (const id of expected) if (!counts[`${NS}:${id}`]) problems.push(id);
  for (const id of ITEMS) {
    try { new ItemStack(id, 1); } catch { problems.push(id); }
  }
  console.log(`${LOG} selftest found ${JSON.stringify(counts)}`);

  // A pond, three blocks deep, in the flat world (grass at y -61).
  dim.runCommand('fill -50 -63 -20 50 -61 -60 water');

  // 1. A motorboat with a 15 hp motor and some fuel drives off north-east.
  const boat = dim.spawnEntity(`${NS}:motorboat_oak`, { x: -40.5, y: -60.3, z: -40.5 });
  boat.setProperty(`${NS}:motor`, 2);
  boat.setRotation({ x: 0, y: 180 });
  setFuel(boat, 8);
  testDrive(boat, { fwd: 1, side: 0 });
  const start = { ...boat.location };

  // 2. A 3x4 raft of planks with a log at one corner and a chest, and a small motor on the
  //    south side pointing south (so it pushes the raft north).
  const P = { x: 20, y: -61, z: -30 };
  dim.runCommand(`fill ${P.x} ${P.y} ${P.z} ${P.x + 2} ${P.y} ${P.z + 3} oak_planks`);
  dim.runCommand(`setblock ${P.x} ${P.y + 1} ${P.z} oak_log`);
  dim.runCommand(`setblock ${P.x + 1} ${P.y + 1} ${P.z + 2} chest`);
  dim.getBlock({ x: P.x + 1, y: P.y + 1, z: P.z + 2 }).getComponent('minecraft:inventory').container.addItem(new ItemStack('minecraft:diamond', 3));
  const motorAt = { x: P.x + 1, y: P.y, z: P.z + 4 };
  mountMotor(dim, motorAt, 'small_motor', 'south');
  const mb = dim.getBlock(motorAt);
  mb.setPermutation(mb.permutation.withState(`${NS}:fuel`, 12));
  let raft;

  await at(5, () => {
    raft = startRaft(dim, motorAt, null, { test: { fwd: 1, side: 0 } });
    if (!raft || raft.failed) problems.push(`raft did not start (${raft?.failed})`);
    else if (raft.cells.length !== 15) problems.push(`raft has ${raft.cells.length} blocks, expected 15`);
  });

  await at(120, () => {
    const moved = Math.hypot(boat.location.x - start.x, boat.location.z - start.z);
    if (moved < 8) problems.push(`motorboat drove ${moved.toFixed(2)} blocks`);
    if (Math.abs(boat.location.y - -60.3) > 0.25) problems.push(`motorboat not floating (y ${boat.location.y.toFixed(2)})`);
    if (!(fuelOf(boat) < 8)) problems.push('motorboat burnt no fuel');
    testDrive(boat, { fwd: 0, side: 0 });
    if (!raft || raft.failed) return;
    const log = raft.cells.find((c) => dim.getBlock(c).typeId === 'minecraft:oak_log');
    if (!log) problems.push('raft lost its log');
    else if (log.z >= P.z - 1) problems.push(`raft did not move north (log at z ${log.z})`);
    else if (dim.getBlock({ x: P.x, y: P.y + 1, z: P.z }).typeId !== 'minecraft:air') problems.push('raft left its log behind');
    console.log(`${LOG} selftest raft moved to ${JSON.stringify(log)}`);
    raft.test = { fwd: 1, side: -1 }; // turn right (clockwise)
  });

  let before;
  await at(10, () => {
    if (!raft || raft.failed) return;
    before = raft.cells.map((c) => ({ ...c, id: dim.getBlock(c).typeId }));
  });

  // Wait for the first quarter turn, then let go.
  for (let t = 0; t < 200 && raft && !raft.failed && raft.heading === 'north'; t++) await at(1, () => {});
  if (raft && !raft.failed) raft.test = { fwd: 0, side: 0 };
  await at(10, () => {
    if (!raft || raft.failed) return;
    if (raft.heading !== 'east') problems.push(`raft did not turn (heading ${raft.heading})`);
    // Where the log should be after a quarter turn clockwise round the middle.
    const logNow = raft.cells.filter((c) => dim.getBlock(c).typeId === 'minecraft:oak_log');
    const chest = raft.cells.find((c) => dim.getBlock(c).typeId === 'minecraft:chest');
    const motor = raft.cells.find((c) => dim.getBlock(c).typeId === `${NS}:small_motor_mounted`);
    console.log(`${LOG} selftest raft turned: log ${JSON.stringify(logNow)} chest ${JSON.stringify(chest)} motor ${JSON.stringify(motor)} ${motor ? dim.getBlock(motor).permutation.getState(`${NS}:facing`) : ''}`);
    if (logNow.length !== 1) problems.push(`after turning, ${logNow.length} logs where the raft says`);
    if (!chest) problems.push('after turning, the chest is not where the raft says');
    else {
      const items = dim.getBlock(chest).getComponent('minecraft:inventory').container;
      let diamonds = 0;
      for (let i = 0; i < items.size; i++) if (items.getItem(i)?.typeId === 'minecraft:diamond') diamonds += items.getItem(i).amount;
      if (diamonds !== 3) problems.push(`chest has ${diamonds} diamonds after the trip`);
    }
    if (!motor) problems.push('after turning, the motor is not where the raft says');
    else if (dim.getBlock(motor).permutation.getState(`${NS}:facing`) !== 'west') problems.push('motor did not turn with the raft');
    // Nothing of the raft is left where it was before the turn, unless the raft is there now.
    const set = new Set(raft.cells.map((c) => `${c.x},${c.y},${c.z}`));
    const left = before?.filter((c) => !set.has(`${c.x},${c.y},${c.z}`) && dim.getBlock(c).typeId === c.id) ?? [];
    if (left.length) problems.push(`raft left ${left.length} blocks behind when turning`);
    moor(raft);
  });

  // 3. A ship: a 70x4 barge of planks (280 blocks, more than a raft may have, and wider than
  //    one structure tile) with a chest. With only an outboard it is too big; with an inboard
  //    engine (24 blocks) on the deck, facing east, it still needs a propeller; with one it
  //    sails east and comes through in one piece.
  const S = { x: -35, y: -61, z: -24 };
  const L = 70;
  dim.runCommand(`fill ${S.x} ${S.y} ${S.z} ${S.x + L - 1} ${S.y} ${S.z + 3} oak_planks`);
  const chestAt = { x: S.x + 35, y: S.y + 1, z: S.z + 1 };
  dim.runCommand(`setblock ${chestAt.x} ${chestAt.y} ${chestAt.z} chest`);
  dim.getBlock(chestAt).getComponent('minecraft:inventory').container.addItem(new ItemStack('minecraft:emerald', 5));
  const outboardAt = { x: S.x - 1, y: S.y, z: S.z + 1 };
  mountMotor(dim, outboardAt, 'small_motor', 'west');
  const ob = dim.getBlock(outboardAt);
  ob.setPermutation(ob.permutation.withState(`${NS}:fuel`, 12));
  let ship;
  await at(5, () => {
    const r = startRaft(dim, outboardAt, null, { test: { fwd: 1, side: 0 } });
    if (!r?.failed) {
      problems.push('a 282-block raft with only an outboard cast off');
      moor(r);
    } else if (r.failed !== 'too_big') problems.push(`the big raft failed for ${r.failed}, not too_big`);
    dim.runCommand(`setblock ${outboardAt.x} ${outboardAt.y} ${outboardAt.z} water`);
    // The engine's first block at its aft end; it reaches 6 blocks east and 2 up.
    const engineAt = { x: S.x + 1, y: S.y + 1, z: S.z + 2 };
    if (!placeEngine(dim, engineAt, 'west')) problems.push('no room for the engine');
    const eb = dim.getBlock(engineAt);
    eb.setPermutation(eb.permutation.withState(`${NS}:fuel`, 12));
    const far = dim.getBlock({ x: S.x + 6, y: S.y + 2, z: S.z + 1 });
    if (far?.typeId !== ENGINE_ID || partOf(far.permutation).join() !== '1,1,5') problems.push(`the engine's far corner is ${far?.typeId} ${far && partOf(far.permutation)}`);
    // Started from another block of the engine: no propeller yet.
    const other = { x: S.x + 4, y: S.y + 2, z: S.z + 1 };
    const none = startRaft(dim, other, null, { test: { fwd: 1, side: 0 } });
    if (!none?.failed) {
      problems.push('a ship without a propeller cast off');
      moor(none);
    } else if (none.failed !== 'no_propeller') problems.push(`the ship without a propeller failed for ${none.failed}`);
    mountPropeller(dim, outboardAt, 'west');
    ship = startRaft(dim, other, null, { test: { fwd: 1, side: 0 } });
    if (!ship || ship.failed) problems.push(`the ship did not start (${ship?.failed})`);
    else if (ship.cells.length !== L * 4 + 26) problems.push(`the ship has ${ship.cells.length} blocks, expected ${L * 4 + 26}`);
    else if (ship.motors.length !== 1) problems.push(`the engine counts as ${ship.motors.length} motors`);
    else if (ship.heading !== 'east') problems.push(`the ship heads ${ship.heading}, not east`);
  });
  await at(80, () => {
    if (!ship || ship.failed) return;
    const chest = ship.cells.find((c) => dim.getBlock(c).typeId === 'minecraft:chest');
    const dx = chest ? chest.x - chestAt.x : 0;
    console.log(`${LOG} selftest ship moved ${dx} blocks east`);
    if (dx < 3) problems.push(`the ship moved ${dx} blocks east`);
    moor(ship);
    let planks = 0, emeralds = 0;
    for (let x = S.x - 2; x < S.x + L + 20; x++) for (let z = S.z - 1; z <= S.z + 4; z++) {
      if (dim.getBlock({ x, y: S.y, z }).typeId === 'minecraft:oak_planks') planks++;
    }
    if (planks !== L * 4) problems.push(`after sailing, ${planks} planks where there were ${L * 4}`);
    let engine = 0, props = 0;
    for (let x = S.x - 2; x < S.x + L + 20; x++) for (let z = S.z - 1; z <= S.z + 4; z++) for (let y = S.y; y <= S.y + 2; y++) {
      const id = dim.getBlock({ x, y, z }).typeId;
      if (id === ENGINE_ID) engine++;
      if (id === PROPELLER_ID) props++;
    }
    if (engine !== 24 || props !== 1) problems.push(`after sailing, ${engine} engine blocks and ${props} propellers`);
    if (dim.getBlock({ x: S.x, y: S.y, z: S.z }).typeId === 'minecraft:oak_planks' && dx >= 1) problems.push('the ship left its stern behind');
    if (chest) {
      const items = dim.getBlock(chest).getComponent('minecraft:inventory').container;
      for (let i = 0; i < items.size; i++) if (items.getItem(i)?.typeId === 'minecraft:emerald') emeralds += items.getItem(i).amount;
    }
    if (emeralds !== 5) problems.push(`the ship's chest has ${emeralds} emeralds`);
    // Nothing spilt from the chests on the way (the raft's and the ship's).
    const dropped = dim.getEntities({ type: 'minecraft:item', location: { x: S.x + L / 2, y: S.y, z: S.z }, maxDistance: 80 });
    if (dropped.length) problems.push(`${dropped.length} items dropped while the raft and the ship sailed: ${dropped.map((e) => { const it = e.getComponent('minecraft:item')?.itemStack; return `${it?.typeId}x${it?.amount}@${Math.floor(e.location.x)},${Math.floor(e.location.y)},${Math.floor(e.location.z)}`; }).join(' ')}`);
  });

  // 4. A raft of stone with a deck hanging over the side and a lily pad by it casts off.
  const R = { x: 30, y: -61, z: -45 };
  dim.runCommand(`fill ${R.x} ${R.y} ${R.z} ${R.x + 2} ${R.y} ${R.z + 2} stone`);
  dim.runCommand(`fill ${R.x - 2} ${R.y + 1} ${R.z + 1} ${R.x + 4} ${R.y + 1} ${R.z + 1} sandstone`);
  // A bowsprit over the water, with air under it.
  dim.runCommand(`setblock ${R.x + 4} ${R.y + 2} ${R.z + 1} sandstone`);
  dim.runCommand(`fill ${R.x + 5} ${R.y + 2} ${R.z + 1} ${R.x + 7} ${R.y + 2} ${R.z + 1} oak_fence`);
  try { dim.runCommand(`setblock ${R.x + 3} ${R.y} ${R.z} waterlily`); } catch { dim.runCommand(`setblock ${R.x + 3} ${R.y} ${R.z} lily_pad`); }
  const stoneMotor = { x: R.x + 1, y: R.y, z: R.z - 1 };
  mountMotor(dim, stoneMotor, 'small_motor', 'north');
  await at(5, () => {
    const r = startRaft(dim, stoneMotor, null, { test: { fwd: 0, side: 0 } });
    if (!r || r.failed) problems.push(`the stone raft did not start (${r?.failed})`);
    else {
      if (r.cells.length !== 9 + 7 + 1 + 3 + 1) problems.push(`the stone raft has ${r.cells.length} blocks, expected 21`);
      moor(r);
    }
  });

  // 5. A platform on four wheels on the grass (at y -61), with a 15 hp motor at the west end,
  //    drives east, climbs a step of stone one block high, rolls off the end of it and parks.
  const V = { x: 0, y: -60, z: 5 };
  dim.runCommand(`fill ${V.x} ${V.y} ${V.z} ${V.x + 3} ${V.y} ${V.z + 2} oak_planks`);
  dim.runCommand(`fill ${V.x + 10} ${V.y} ${V.z - 3} ${V.x + 12} ${V.y} ${V.z + 5} stone`);
  dim.runCommand(`setblock ${V.x + 7} ${V.y} ${V.z + 1} poppy`);
  dim.runCommand(`setblock ${V.x + 1} ${V.y + 1} ${V.z + 1} chest`);
  dim.getBlock({ x: V.x + 1, y: V.y + 1, z: V.z + 1 }).getComponent('minecraft:inventory').container.addItem(new ItemStack('minecraft:gold_ingot', 4));
  for (const x of [V.x, V.x + 3]) {
    mountFaced(dim, { x, y: V.y, z: V.z - 1 }, 'wheel', 'north');
    mountFaced(dim, { x, y: V.y, z: V.z + 3 }, 'wheel', 'south');
  }
  const carMotor = { x: V.x - 1, y: V.y, z: V.z + 1 };
  mountMotor(dim, carMotor, 'medium_motor', 'west');
  const cm = dim.getBlock(carMotor);
  cm.setPermutation(cm.permutation.withState(`${NS}:fuel`, 12));
  let car, climbed = false;
  await at(5, () => {
    car = startRaft(dim, carMotor, null, { test: { fwd: 1, side: 0 } });
    if (!car || car.failed) problems.push(`the vehicle did not start (${car?.failed})`);
    else if (!car.land) problems.push('the vehicle is not on land');
    else if (car.cells.length !== 12 + 1 + 4 + 1) problems.push(`the vehicle has ${car.cells.length} blocks, expected 18`);
  });
  const chestOf = () => car.cells.find((c) => dim.getBlock(c).typeId === 'minecraft:chest');
  for (let t = 0; t < 300 && car && !car.failed && car.test.fwd; t++) {
    await at(1, () => {
      const c = chestOf();
      if (c && c.y > V.y + 1) climbed = true;
      if (c && c.x >= V.x + 15) car.test = { fwd: 0, side: 0 };
    });
  }
  await at(40, () => {
    if (!car || car.failed) return;
    const c = chestOf();
    console.log(`${LOG} selftest vehicle drove to ${JSON.stringify(c)}`);
    if (!c) problems.push('the vehicle lost its chest');
    else {
      if (c.x < V.x + 15) problems.push(`the vehicle drove only to x ${c.x}`);
      if (c.y !== V.y + 1) problems.push(`the vehicle did not come down off the step (chest at y ${c.y})`);
      const items = dim.getBlock(c).getComponent('minecraft:inventory').container;
      let gold = 0;
      for (let i = 0; i < items.size; i++) if (items.getItem(i)?.typeId === 'minecraft:gold_ingot') gold += items.getItem(i).amount;
      if (gold !== 4) problems.push(`the vehicle's chest has ${gold} gold`);
    }
    if (!climbed) problems.push('the vehicle never climbed the step');
    moor(car);
    let planks = 0, wheels = 0;
    for (let x = V.x - 2; x < V.x + 40; x++) for (let z = V.z - 2; z <= V.z + 4; z++) for (let y = V.y; y <= V.y + 2; y++) {
      const id = dim.getBlock({ x, y, z }).typeId;
      if (id === 'minecraft:oak_planks') planks++;
      if (id === WHEEL_ID) wheels++;
    }
    if (planks !== 12 || wheels !== 4) problems.push(`after parking, ${planks} planks and ${wheels} wheels`);
  });

  // 6. A car: a 4x3 platform on four oversize wheels, a V8 on top at the front (east end) and a
  //    steering wheel, drives east up a step of stone two blocks high and off the end of it.
  const W = { x: 0, y: -60, z: 15 };
  dim.runCommand(`fill ${W.x} ${W.y} ${W.z} ${W.x + 3} ${W.y} ${W.z + 2} oak_planks`);
  dim.runCommand(`fill ${W.x + 10} ${W.y} ${W.z - 3} ${W.x + 12} ${W.y + 1} ${W.z + 5} stone`);
  dim.runCommand(`setblock ${W.x + 1} ${W.y + 1} ${W.z + 1} ${NS}:steering_wheel ["minecraft:cardinal_direction"="east"]`);
  for (const x of [W.x, W.x + 3]) {
    mountFaced(dim, { x, y: W.y, z: W.z - 1 }, 'big_wheel', 'north');
    mountFaced(dim, { x, y: W.y, z: W.z + 3 }, 'big_wheel', 'south');
  }
  const v8At = { x: W.x + 3, y: W.y + 1, z: W.z + 1 };
  mountMotor(dim, v8At, 'v8_engine', 'west');
  const v8b = dim.getBlock(v8At);
  v8b.setPermutation(v8b.permutation.withState(`${NS}:fuel`, 12));
  let truck, climbed2 = false;
  const V8_ID = `${NS}:v8_engine_mounted`;
  await at(5, () => {
    truck = startRaft(dim, v8At, null, { test: { fwd: 1, side: 0 } });
    if (!truck || truck.failed) problems.push(`the car did not start (${truck?.failed})`);
    else if (!truck.land || truck.climb !== 2) problems.push(`the car: land ${truck.land}, climbs ${truck.climb}`);
    else if (truck.cells.length !== 12 + 1 + 1 + 4) problems.push(`the car has ${truck.cells.length} blocks, expected 18`);
  });
  const engineOf = () => truck.cells.find((c) => dim.getBlock(c).typeId === V8_ID);
  for (let t = 0; t < 300 && truck && !truck.failed && truck.test.fwd; t++) {
    await at(1, () => {
      const c = engineOf();
      if (c && c.y >= W.y + 3) climbed2 = true;
      if (c && c.x >= W.x + 18) truck.test = { fwd: 0, side: 0 };
    });
  }
  await at(40, () => {
    if (!truck || truck.failed) return;
    const c = engineOf();
    console.log(`${LOG} selftest car drove to ${JSON.stringify(c)}`);
    if (!c) problems.push('the car lost its engine');
    else {
      if (c.x < W.x + 18) problems.push(`the car drove only to x ${c.x}`);
      if (c.y !== W.y + 1) problems.push(`the car did not come down off the step (engine at y ${c.y})`);
    }
    if (!climbed2) problems.push('the car never climbed the step of two blocks');
    moor(truck);
    let big = 0, helms = 0;
    for (let x = W.x - 2; x < W.x + 40; x++) for (let z = W.z - 2; z <= W.z + 4; z++) for (let y = W.y; y <= W.y + 4; y++) {
      const id = dim.getBlock({ x, y, z }).typeId;
      if (id === BIG_WHEEL_ID) big++;
      if (id === `${NS}:steering_wheel`) helms++;
    }
    if (big !== 4 || helms !== 1) problems.push(`after parking the car, ${big} oversize wheels and ${helms} steering wheels`);
  });

  await at(10, () => {
    console.log(problems.length ? `${LOG} selftest FAIL: ${problems.join('; ')}` : `${LOG} selftest PASS`);
  });
}
