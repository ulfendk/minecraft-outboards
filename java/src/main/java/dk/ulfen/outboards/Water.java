package dk.ulfen.outboards;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * How a boat or raft with outboard motors moves on the water: a line-for-line port of
 * src/lib/water.mjs, which the Bedrock add-on runs (OutboardGameTests.waterMatchesJs checks
 * that they agree). Units are blocks and ticks; yaw is Minecraft's.
 */
public final class Water {
	public static final double K = 0.105;
	public static final double DRAG = 0.05;
	public static final double BOAT_MASS = 6;
	public static final double SPOOL = 0.04;
	public static final double REVERSE = 0.5;
	public static final int MAX_RAFT = 256;
	public static final int MAX_SHIP = 4096;
	public static final double ROLL = 0.035;
	public static final double BRAKE = 0.15;

	private Water() {}

	public record Input(double fwd, double side) {
		public static final Input NONE = new Input(0, 0);
	}

	/** afloat: on (or in) water; land: on wheels on the ground; fuel: the motors have fuel. */
	public record Env(boolean afloat, boolean fuel, boolean land) {
		public Env(boolean afloat, boolean fuel) {
			this(afloat, fuel, false);
		}
	}

	public record Vessel(double thrust, double mass, double maxSpeed, double turn) {}

	public static final class State {
		public double speed, yaw, throttle, vx, vz, burn;

		public static State initial(double yaw) {
			State s = new State();
			s.yaw = yaw;
			return s;
		}

		public State copy() {
			State s = new State();
			s.speed = speed; s.yaw = yaw; s.throttle = throttle; s.vx = vx; s.vz = vz; s.burn = burn;
			return s;
		}
	}

	private static double clamp(double v, double lo, double hi) {
		return Math.max(lo, Math.min(hi, v));
	}

	private static double toward(double v, double target, double rate) {
		return v < target ? Math.min(target, v + rate) : Math.max(target, v - rate);
	}

	private static double r6(double n) {
		return Math.round(n * 1e6) / 1e6;
	}

	public static Vessel vessel(List<MotorSpec> motors, double mass) {
		double thrust = 0, max = 0;
		for (MotorSpec m : motors) {
			thrust += m.thrust;
			max = Math.max(max, m.maxSpeed);
		}
		return new Vessel(thrust, mass, max, r6(clamp(4 / Math.sqrt(mass / BOAT_MASS), 0.6, 4)));
	}

	public static double topSpeed(Vessel v) {
		return Math.min(v.maxSpeed(), K * v.thrust() / (v.mass() * DRAG));
	}

	/** ... and on wheels on land. */
	public static double landTopSpeed(Vessel v) {
		return Math.min(v.maxSpeed(), K * v.thrust() / (v.mass() * ROLL));
	}

	public static State step(State s, Input input, Vessel v, Env env) {
		double target = !env.fuel() ? 0 : input.fwd() > 0 ? 1 : input.fwd() < 0 ? -REVERSE : 0;
		double throttle = toward(s.throttle, target, SPOOL);
		double speed = s.speed;
		if (env.land()) {
			speed += K * v.thrust() * throttle / v.mass() - (target == 0 ? BRAKE : ROLL) * speed;
			speed = clamp(speed, -v.maxSpeed() * REVERSE, v.maxSpeed());
		} else if (env.afloat()) {
			speed += K * v.thrust() * throttle / v.mass() - DRAG * speed;
			speed = clamp(speed, -v.maxSpeed() * REVERSE, v.maxSpeed());
		} else {
			speed *= 0.5;
		}
		if (Math.abs(speed) < (env.land() ? 2e-3 : 1e-4) && throttle == 0) speed = 0;
		double bite = clamp(0.25 + Math.abs(speed) / 0.25, 0, 1) * (env.afloat() || env.land() ? 1 : 0.2);
		double yaw = s.yaw - input.side() * v.turn() * bite;
		yaw = ((yaw % 360) + 360) % 360;
		double rad = yaw * Math.PI / 180;
		State out = new State();
		out.speed = r6(speed);
		out.yaw = r6(yaw);
		out.throttle = r6(throttle);
		out.vx = r6(-Math.sin(rad) * speed);
		out.vz = r6(Math.cos(rad) * speed);
		out.burn = r6(Math.abs(throttle));
		return out;
	}

	// ------------------------------------------------------------ rafts

	public static final Pattern WATERY = Pattern.compile("^minecraft:(water|flowing_water|seagrass|tall_seagrass|kelp|kelp_plant|bubble_column)$");
	/** Natural ground (see GROUND in water.mjs). */
	public static final Pattern GROUND = Pattern.compile("^minecraft:(bedrock|deepslate|dirt|coarse_dirt|grass_block|podzol|mycelium|rooted_dirt|mud|clay|sand|red_sand|gravel|netherrack|end_stone|.*_ore|dirt_path|farmland|suspicious_sand|suspicious_gravel|magma)$");
	/** Plants and the like, never part of a raft and never in its way (see SOFT in water.mjs). */
	public static final Pattern SOFT = Pattern.compile("^minecraft:(lily_pad|waterlily|sea_pickle|(dead_)?(tube|brain|bubble|fire|horn)_coral(_fan|_wall_fan)?|coral_fan.*|short_grass|tall_grass|fern|large_fern|dead_bush|deadbush|short_dry_grass|tall_dry_grass|bush|sugar_cane|reeds|vine|glow_lichen|snow_layer|leaf_litter|dandelion|poppy|blue_orchid|allium|azure_bluet|.*_tulip|oxeye_daisy|cornflower|lily_of_the_valley|sunflower|lilac|rose_bush|peony|red_flower|yellow_flower|double_plant|pink_petals|wildflowers|firefly_bush|torchflower|pitcher_plant|brown_mushroom|red_mushroom|cave_air|void_air|light_block.*|structure_void)$");

	/** Block id at a position ("minecraft:air" ...), or null where the world isn't loaded. */
	public interface Getter {
		String get(int x, int y, int z);
	}

	public record Cell(int x, int y, int z) {}

	/** ok, or a reason: too_big, grounded, not_afloat, no_wheels, no_ground. land: a vehicle on wheels. */
	public record Scan(boolean ok, String reason, List<Cell> cells, boolean land, List<Cell> wheels) {
		static Scan fail(String reason) {
			return new Scan(false, reason, List.of(), false, List.of());
		}
	}

	private static final int[][] N6 = {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}};

	private static boolean watery(String id) {
		return id != null && WATERY.matcher(id).matches();
	}

	public static boolean soft(String id) {
		return id != null && SOFT.matcher(id).matches();
	}

	/** Nothing there: air, water or a plant. */
	public static boolean isOpen(String id) {
		return id != null && (id.equals("minecraft:air") || watery(id) || soft(id));
	}

	/** Does the block under a wheel hold it up? */
	public static boolean holds(String id) {
		return id != null && !isOpen(id);
	}

	/** The raft a block belongs to (see scanRaft in water.mjs). */
	public static Scan scanRaft(Getter get, Cell start, int max) {
		Set<Cell> seen = new HashSet<>();
		seen.add(start);
		List<Cell> cells = new ArrayList<>();
		ArrayDeque<Cell> queue = new ArrayDeque<>();
		queue.add(start);
		while (!queue.isEmpty()) {
			Cell c = queue.poll();
			String id = get.get(c.x(), c.y(), c.z());
			if (id != null && GROUND.matcher(id).matches()) return Scan.fail("grounded");
			cells.add(c);
			if (cells.size() > max) return Scan.fail("too_big");
			for (int[] d : N6) {
				Cell n = new Cell(c.x() + d[0], c.y() + d[1], c.z() + d[2]);
				if (!seen.add(n)) continue;
				String nid = get.get(n.x(), n.y(), n.z());
				if (nid == null || isOpen(nid)) continue;
				queue.add(n);
			}
		}
		int[] wb = afloat(get, cells);
		if (wb[0] == 0) return Scan.fail("not_afloat");
		if (wb[0] < wb[1] / 2.0) return Scan.fail("grounded");
		return new Scan(true, null, cells, false, List.of());
	}

	/** {wet, bottoms}: columns resting on water, of those resting on anything (see afloat in water.mjs). */
	public static int[] afloat(Getter get, List<Cell> cells) {
		Map<Long, Cell> lowest = new HashMap<>();
		for (Cell c : cells) {
			long k = ((long) c.x() << 32) ^ (c.z() & 0xffffffffL);
			Cell b = lowest.get(k);
			if (b == null || b.y() > c.y()) lowest.put(k, c);
		}
		int wet = 0, bottoms = 0;
		for (Cell b : lowest.values()) {
			String under = get.get(b.x(), b.y() - 1, b.z());
			if (under == null) under = "minecraft:air";
			if (under.equals("minecraft:air") || soft(under)) continue;
			bottoms++;
			if (watery(under)) wet++;
		}
		return new int[] {wet, bottoms};
	}

	private static List<Cell> flood(Getter get, Cell start, java.util.function.Predicate<String> isWheel, int floor, int max) {
		Set<Cell> seen = new HashSet<>();
		seen.add(start);
		List<Cell> cells = new ArrayList<>();
		ArrayDeque<Cell> queue = new ArrayDeque<>();
		queue.add(start);
		while (!queue.isEmpty() && cells.size() <= max) {
			Cell c = queue.poll();
			cells.add(c);
			for (int[] d : N6) {
				Cell n = new Cell(c.x() + d[0], c.y() + d[1], c.z() + d[2]);
				if (n.y() < floor) continue;
				if (!seen.add(n)) continue;
				String nid = get.get(n.x(), n.y(), n.z());
				if (nid == null || isOpen(nid) || GROUND.matcher(nid).matches()) continue;
				if (d[1] == -1 && isWheel.test(get.get(c.x(), c.y(), c.z()))) continue;
				queue.add(n);
			}
		}
		return cells;
	}

	/** A vehicle on wheels (see scanLand in water.mjs). */
	public static Scan scanLand(Getter get, Cell start, java.util.function.Predicate<String> isWheel, int max) {
		List<Cell> first = flood(get, start, isWheel, Integer.MIN_VALUE, max).stream().filter(c -> isWheel.test(get.get(c.x(), c.y(), c.z()))).toList();
		if (first.isEmpty()) return Scan.fail("no_wheels");
		int floor = Integer.MAX_VALUE;
		for (Cell c : first) floor = Math.min(floor, c.y());
		if (start.y() < floor) return Scan.fail("no_wheels");
		List<Cell> cells = flood(get, start, isWheel, floor, max);
		if (cells.size() > max) return Scan.fail("too_big");
		Set<Cell> inside = new HashSet<>(cells);
		List<Cell> wheels = cells.stream().filter(c -> isWheel.test(get.get(c.x(), c.y(), c.z()))).toList();
		boolean stands = false;
		for (Cell w : wheels) {
			Cell under = new Cell(w.x(), w.y() - 1, w.z());
			if (!inside.contains(under) && holds(get.get(under.x(), under.y(), under.z()))) stands = true;
		}
		if (!stands) return Scan.fail("no_ground");
		return new Scan(true, null, cells, true, wheels);
	}

	/** The raft, ship or vehicle on wheels a block belongs to (see scanVessel in water.mjs). */
	public static Scan scanVessel(Getter get, Cell start, java.util.function.Predicate<String> isInboard, java.util.function.Predicate<String> isWheel) {
		Scan r = scanRaft(get, start, MAX_SHIP);
		if (!r.ok()) {
			Scan l = scanLand(get, start, isWheel, MAX_SHIP);
			if (!l.ok() && !"too_big".equals(l.reason())) return r;
			r = l;
			if (!r.ok()) return r;
		}
		if (r.cells().size() > MAX_RAFT && r.cells().stream().noneMatch(c -> isInboard.test(get.get(c.x(), c.y(), c.z())))) return Scan.fail("too_big");
		return r;
	}

	/** The water level a raft floats at: the highest water block next to or under it. */
	public static int waterLevel(Getter get, List<Cell> cells) {
		Set<Cell> in = new HashSet<>(cells);
		int level = Integer.MIN_VALUE;
		int min = Integer.MAX_VALUE;
		for (Cell c : cells) {
			min = Math.min(min, c.y());
			for (int[] d : N6) {
				Cell n = new Cell(c.x() + d[0], c.y() + d[1], c.z() + d[2]);
				if (in.contains(n)) continue;
				String id = get.get(n.x(), n.y(), n.z());
				if ("minecraft:water".equals(id) || "minecraft:flowing_water".equals(id)) level = Math.max(level, n.y());
			}
		}
		return level == Integer.MIN_VALUE ? min - 1 : level;
	}

	// ------------------------------------------------------------ the inboard engine

	/** The inboard engine is built of blocks: 2 wide, 2 high and 6 long. */
	public static final int[] ENGINE = {2, 2, 6};

	/** Quarter turns from north for a horizontal facing ("north", "east", ...). */
	public static int quarter(String facing) {
		return switch (facing) {
			case "east" -> 1;
			case "south" -> 2;
			case "west" -> 3;
			default -> 0;
		};
	}

	/** Offset of an engine part from part 0,0,0, with the propeller end pointing `facing` (see engineCells in water.mjs). */
	public static int[] engineOffset(int px, int py, int pz, String facing) {
		int[] r = rotateQuarter(px, pz, quarter(facing));
		return new int[] {r[0], py, r[1]};
	}

	/** Turns a horizontal offset by quarter turns clockwise (east -> south). */
	public static int[] rotateQuarter(int x, int z, int quarters) {
		int q = ((quarters % 4) + 4) % 4;
		return switch (q) {
			case 1 -> new int[] {-z, x};
			case 2 -> new int[] {-x, -z};
			case 3 -> new int[] {z, -x};
			default -> new int[] {x, z};
		};
	}
}
