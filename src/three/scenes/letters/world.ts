import type Rapier from "@dimforge/rapier3d-compat";
import { Quaternion, type Object3D } from "three";
import type { Driven } from "@/lib/driver";
import { BACK } from "./hall";
import { CAP, type Letter } from "./type";

// Enough grip that a push tips a letter over instead of sliding it along.
// The letters are solid bodies, the car is a moving wall they can't push back.

// a letter that leans further than this is down
const LEAN = Math.cos((35 * Math.PI) / 180);
const FASTEST = 11;
const SPIN = 7;
const FALL = 3;
const RISE = 0.9;
const CLEAR = 3.1;
const UPRIGHT = new Quaternion();

type Phase = "held" | "falling" | "free" | "rising";

export type Standing = {
  body: Rapier.RigidBody;
  home: { x: number; z: number };
  width: number;
  phase: Phase;
  // seconds in this phase, negative waits
  t: number;
  from: { x: number; y: number; z: number; turn: Quaternion };
};

export function makeWorld(R: typeof Rapier, letters: Letter[]) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const fixed = (x: number, y: number, z: number, a: number, b: number, c: number) =>
    world.createCollider(R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z).setFriction(1));
  fixed(0, -1, 0, 80, 1, 80);
  fixed(0, 10, BACK - 1, 80, 10, 1);
  // before they block the view
  fixed(0, 10, 9.5, 80, 10, 1);
  // move with the size of the window
  const ends = [-1, 1].map((side) => ({ side, wall: fixed(side * 40, 10, 0, 1, 10, 30) }));

  const standing: Standing[] = letters.map(({ solids, width }) => {
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic().setLinearDamping(0.15).setAngularDamping(0.35).setCcdEnabled(true),
    );
    for (const corners of solids) {
      const piece = R.ColliderDesc.convexHull(corners);
      if (piece) world.createCollider(piece.setDensity(70).setFriction(1).setRestitution(0.08), body);
    }
    return { body, width, home: { x: 0, z: 0 }, phase: "held", t: 0, from: { x: 0, y: 0, z: 0, turn: new Quaternion() } };
  });

  const car = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 60));
  const shell = [
    R.ColliderDesc.cuboid(0.94, 0.27, 2.2).setTranslation(0, 0.43, 0),
    R.ColliderDesc.cuboid(0.68, 0.22, 1.05).setTranslation(0, 0.92, -0.25),
  ].map((part) => world.createCollider(part.setFriction(0.1), car));
  const parts = new Map<number, Standing>();
  for (const letter of standing) parts.set(letter.body.handle, letter);
  let touched = new Set<number>();

  const turn = new Quaternion();
  const hold = (letter: Standing, height: number) => {
    letter.phase = "held";
    letter.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
    letter.body.setTranslation({ x: letter.home.x, y: height, z: letter.home.z }, true);
    letter.body.setRotation(UPRIGHT, true);
  };
  const isDown = ({ phase, body }: Standing) => {
    const { x, z } = body.rotation();
    return phase === "free" && 1 - 2 * (x * x + z * z) < LEAN;
  };

  return {
    standing,
    isDown,
    ends(half: number) {
      for (const { side, wall } of ends) wall.setTranslation({ x: side * (half + 2.2), y: 10, z: 0 });
    },
    // hang them up, to fall one after another
    hang(height: number, wait: (i: number) => number) {
      standing.forEach((letter, i) => {
        hold(letter, height + CAP / 2);
        letter.t = -wait(i);
      });
    },
    lift(wait: (i: number) => number) {
      standing.forEach((letter, i) => {
        const { body, from } = letter;
        Object.assign(from, body.translation());
        from.turn.copy(body.rotation() as Quaternion);
        letter.phase = "rising";
        letter.t = -wait(i);
        body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
      });
    },
    place({ x, z, yaw }: Driven, jump: boolean) {
      turn.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
      if (jump) {
        car.setTranslation({ x, y: 0, z }, true);
        car.setRotation(turn, true);
      }
      car.setNextKinematicTranslation({ x, y: 0, z });
      car.setNextKinematicRotation(turn);
    },
    // returns how many letters landed, and how many the car has just hit
    step(dt: number, at: { x: number; z: number }, wait: boolean) {
      let landed = 0;
      for (const letter of standing) {
        const { body, home, from } = letter;
        letter.t += dt;
        if (letter.phase === "rising" && letter.t > 0) {
          const k = Math.min(1, letter.t / RISE);
          const ease = k * k * (3 - 2 * k);
          const high = CAP / 2 + 1.9;
          body.setNextKinematicTranslation({
            x: from.x + (home.x - from.x) * ease,
            y: from.y + (high - from.y) * ease,
            z: from.z + (home.z - from.z) * ease,
          });
          body.setNextKinematicRotation(turn.copy(from.turn).slerp(UPRIGHT, ease));
          if (k === 1) {
            letter.phase = "held";
            letter.t = -0.15;
          }
        } else if (letter.phase === "held" && letter.t > 0) {
          // not on top of the car
          const free = Math.abs(at.x - home.x) > CLEAR + letter.width / 2 - 0.7 || Math.abs(at.z - home.z) > CLEAR;
          if (wait || !free) continue;
          letter.phase = "falling";
          letter.t = 0;
          body.setBodyType(R.RigidBodyType.Dynamic, true);
          body.setRotation(UPRIGHT, true);
          body.lockRotations(true, true);
          body.setLinvel({ x: 0, y: -FALL, z: 0 }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        } else if (letter.phase === "falling") {
          const low = body.translation().y < CAP / 2 + 0.04;
          if ((low && Math.abs(body.linvel().y) < 0.4) || letter.t > 3) {
            letter.phase = "free";
            body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            body.lockRotations(false, true);
            landed++;
          }
        } else if (letter.phase === "free" && !body.isSleeping()) {
          const speed = body.linvel();
          const fast = Math.hypot(speed.x, speed.y, speed.z);
          if (fast > FASTEST) {
            const k = FASTEST / fast;
            body.setLinvel({ x: speed.x * k, y: speed.y * k, z: speed.z * k }, true);
          }
          const spin = body.angvel();
          const round = Math.hypot(spin.x, spin.y, spin.z);
          if (round > SPIN) {
            const k = SPIN / round;
            body.setAngvel({ x: spin.x * k, y: spin.y * k, z: spin.z * k }, true);
          }
        }
      }
      world.timestep = dt;
      world.step();

      const touching = new Set<number>();
      for (const part of shell) {
        world.contactPairsWith(part, (other) => {
          const body = other.parent();
          if (!body || !parts.has(body.handle)) return;
          world.contactPair(part, other, (manifold) => {
            if (manifold.numContacts() > 0) touching.add(body.handle);
          });
        });
      }
      let hit = 0;
      for (const handle of touching) if (!touched.has(handle)) hit++;
      touched = touching;
      return { landed, hit, touching: touching.size };
    },
    show(objects: Object3D[]) {
      standing.forEach(({ body }, i) => {
        objects[i].position.copy(body.translation() as Object3D["position"]);
        objects[i].quaternion.copy(body.rotation() as Quaternion);
      });
    },
    calm: () =>
      standing.every(({ phase, body }) => {
        if (phase !== "free") return false;
        if (body.isSleeping()) return true;
        const speed = body.linvel();
        const spin = body.angvel();
        return Math.hypot(speed.x, speed.y, speed.z) + Math.hypot(spin.x, spin.y, spin.z) < 0.02;
      }),
    free: () => world.free(),
  };
}
