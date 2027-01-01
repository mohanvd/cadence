import * as React from 'react';
import { pathKey } from '@/lib/identity';
import type { Shelf } from '@/lib/videos';
import { useLibraryStore } from '@/store/libraryStore';

export interface Lesson {
  course: Shelf;
  /** Its place in the course, from 0. */
  at: number;
}

/** Which lesson of which course a file is. Null for anything else. */
export function useLesson(path: string | null): Lesson | null {
  const courses = useLibraryStore((state) => state.sorted.courses);
  return React.useMemo(() => {
    if (!path) return null;
    const key = pathKey(path);
    for (const course of courses) {
      const at = course.videos.findIndex((video) => pathKey(video.path) === key);
      if (at !== -1) return { course, at };
    }
    return null;
  }, [courses, path]);
}
