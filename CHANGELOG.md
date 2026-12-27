# Changelog

## [0.5.0] - 2026-12-27
### Added
- Inboard V8 Engine (400 hp), on Bedrock and Java: one block, for cars and motor launches. Place it on top of a platform or inside a hull, facing the way you want to go. On land it drives the wheels (a car of 40 blocks does 69 km/h on Java); on the water it needs a Propeller and Shaft. Burns coal, charcoal and blaze rods.
- Electric Motor (150 hp): the same, silent, charged with redstone.
- Steering Wheel: a car's dashboard and wheel. Right-click it to drive, like the ship's wheel.
- Oversize Wheel: a wheel almost two blocks tall. A vehicle on nothing but oversize wheels climbs steps of two blocks.
- Handbook: top speed in a car for the new motors; the "On wheels" page tells how to build a car.

### Changed
- The inboard engine, the V8 and the electric motor say so when used on a boat: they go inside a hull or on a vehicle.

## [0.4.0] - 2026-12-27
### Added
- Wheels, on Bedrock and Java: build a platform of any blocks on land, use wheels on the sides of its bottom blocks, put a motor (or an inboard engine) on it, fill it up and right-click it, or a ship's wheel, to drive off. It climbs steps of one block, rolls down any drop and stops at water; chests, players and animals come along. Sneak to stop and park. It can stand on grass, sand or a road of any blocks: only the wheels touch the ground.
- Handbook page "On wheels", in English and Danish.

### Fixed
- Rafts built of stone, sandstone, granite, diorite, andesite, tuff, calcite, terracotta, ice or snow blocks were taken for the shore and would not cast off.
- A deck wider than the hull, or a bowsprit, counted as resting on dry land, so the raft was "stuck on the shore" or ran "aground" in open water.
- Lily pads, sea pickles, coral, grass, flowers, sugar cane and vines next to a raft tied it to the shore (or made it part of the raft), and stopped it when it sailed into them. Now a raft never takes them along and pushes through them.

## [0.3.0] - 2026-11-07
### Changed
- The Inboard Engine is now a real ship's engine: a V-engine 2 blocks wide, 2 high and 6 long, built of 24 blocks ahead of you when you place it. Using any of its blocks fills it up or casts off; breaking any of them takes the whole engine away and gives it back.

### Added
- Propeller and Shaft: a stern tube, shaft, bronze four-bladed propeller and rudder. Fit it to the stern at or below the water line like an outboard. An inboard engine only pushes a ship that has one; without it, casting off says so.
- Bedrock: the engine's blocks and propellers turn with the ship.

## [0.2.0] - 2026-11-07
### Added
- Inboard Engine (20,000 hp), on Bedrock and Java: a ship's diesel the size of a block. Place it anywhere inside a hull, facing the way the ship should go. With one aboard, a raft may be a ship of up to 4,096 blocks (256 without). One engine drives a ship of 1,000 blocks at 36 km/h; fit several for the biggest ships.
- It burns coal blocks, lava buckets (you keep the bucket) and blaze rods. A full tank lasts 3 minutes at full throttle. It is too big for a boat.
- Handbook page about ships, in English and Danish.

### Changed
- Bedrock: rafts are copied in tiles of 64×64 blocks (the most a structure holds). Going straight on, only the blocks the raft has left are cleared. Ships of more than 256 blocks move at most 11 km/h.
- Java: a ship's block displays are moved less often the bigger it is (every tick up to 512 blocks, every 8 ticks at 4,096), and the clients glide them in between.

### Fixed
- Bedrock: chests on a moving raft spilt their contents into the water at every step, so items were duplicated. Now they arrive with exactly what was in them.

## [0.1.0] - 2026-10-22
### Added
- Four outboard motors, on Bedrock and Java: 2 hp, 15 hp, a 90 hp V4 and a silent electric trolling motor. Each has its own model with a spinning propeller, and a recipe.
- Motorboats: use a motor on any wooden boat or a bamboo raft to clamp it on. Drive with W/S and A/D; sneak and right-click with an empty hand (or break it) to get the boat and the motor back.
- Rafts built from blocks: build anything on the water (up to 256 blocks), clamp motors onto its side at the water line, and right-click a motor or a ship's wheel to cast off. Chests keep their contents, and players and animals on the deck come along. Every motor on the raft pushes; big rafts are slower and turn slower.
  - Java Edition: the raft glides and turns smoothly, and is put down as blocks again, lined up with the world, when you stop.
  - Bedrock Edition: the raft moves a block at a time and turns in quarter turns.
- Fuel: coal, charcoal and blaze rods for the petrol motors, redstone for the electric one. Right-click a motor with fuel to fill it up.
- One water model for both editions (speed, drag, steering, fuel use), checked against each other in the tests.
- Ship's wheel, Outboard Handbook, English and Danish.
