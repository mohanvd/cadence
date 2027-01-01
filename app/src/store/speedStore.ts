import { create } from 'zustand';
import { usePlayerStore } from './playerStore';
import { readSaved, save } from './storage';

const USUAL = 'cadence-speed';
const COURSES = 'cadence-course-speeds';

const isSpeed = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

function savedCourses(): Record<string, number> {
  const saved = readSaved(COURSES);
  if (typeof saved !== 'object' || saved === null) return {};
  return Object.fromEntries(Object.entries(saved).filter(([, speed]) => isSpeed(speed)));
}

interface SpeedState {
  /** The speed of everything that is not in a course. */
  usual: number;
  /** The speed of each course that was given one of its own. */
  courses: Record<string, number>;
  /** The course that is open. */
  course: string | null;
}

/**
 * How fast things play, kept from one launch to the next.
 *
 * A course keeps its own speed, because it belongs to a lecturer and not to the
 * viewer: twice normal for one is no reason to hear a film that way after.
 */
export const useSpeedStore = create<SpeedState>(() => {
  const usual = readSaved(USUAL);
  return { usual: isSpeed(usual) ? usual : 1, courses: savedCourses(), course: null };
});

/** The speed something will play at, by the course it is in. */
export const useSpeedIn = (course: string | null): number =>
  useSpeedStore((state) => (course ? state.courses[course] : undefined) ?? state.usual);

/** Go into a course, or out of one, and play at the speed that belongs there. */
export function enterCourse(course: string | null): void {
  useSpeedStore.setState({ course });
  const { courses, usual } = useSpeedStore.getState();
  usePlayerStore.getState().setRate((course ? courses[course] : undefined) ?? usual);
}

/** Start at the saved speed, and keep every change to it. */
export function followSpeed(): () => void {
  usePlayerStore.getState().setRate(useSpeedStore.getState().usual);
  return usePlayerStore.subscribe(({ rate }, before) => {
    if (rate === before.rate) return;
    const { course, courses, usual } = useSpeedStore.getState();
    if (!course) {
      useSpeedStore.setState({ usual: rate });
      save(USUAL, rate);
    } else if (rate !== (courses[course] ?? usual)) {
      const next = { ...courses, [course]: rate };
      useSpeedStore.setState({ courses: next });
      save(COURSES, next);
    }
  });
}
