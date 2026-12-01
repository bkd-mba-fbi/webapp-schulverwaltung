import { Injectable, inject } from "@angular/core";
import { isEqual, uniq } from "lodash-es";
import {
  BehaviorSubject,
  Observable,
  ReplaySubject,
  combineLatest,
  distinctUntilChanged,
  map,
  merge,
  of,
  shareReplay,
  startWith,
  switchMap,
} from "rxjs";
import { scan, skip } from "rxjs/operators";
import { EventScope } from "src/app/events/components/common/events-scope-select/events-scope-select.component";
import { gradingScaleOfTest, resultOfStudent } from "../../events/utils/tests";
import { Course, FinalGrading, Grading } from "../models/course.model";
import { Grade, GradingScale } from "../models/grading-scale.model";
import { Test } from "../models/test.model";
import { filterEventsForScope } from "../utils/courses";
import { notNull } from "../utils/filter";
import { ValueWithWeight } from "../utils/math";
import { CoursesRestService } from "./courses-rest.service";
import { GradingScalesRestService } from "./grading-scales-rest.service";
import { LoadingService } from "./loading-service";
import { ReportsService } from "./reports.service";
import { SubscriptionsRestService } from "./subscriptions-rest.service";

const GRADES_CONTEXT = "studentDossierGrades";

type CoursesAction =
  | {
      type: "initializeCourses";
      payload: ReadonlyArray<Course>;
    }
  | {
      type: "updateCourses";
      payload: Test;
    };

@Injectable()
export class StudentGradesService {
  private readonly coursesRestService = inject(CoursesRestService);
  private readonly subscriptionRestService = inject(SubscriptionsRestService);
  private readonly reportsService = inject(ReportsService);
  private readonly loadingService = inject(LoadingService);
  private readonly gradingScalesRestService = inject(GradingScalesRestService);

  private readonly studentId$ = new ReplaySubject<number>(1);
  private readonly scopeSubject$ = new BehaviorSubject<EventScope>("current");
  scope$ = this.scopeSubject$.asObservable();

  private readonly subscriptionAndEventsIds$ = this.studentId$.pipe(
    switchMap(this.loadSubscriptionAndEventIds.bind(this)),
    shareReplay(1),
  );
  private readonly subscriptionIds$ = this.subscriptionAndEventsIds$.pipe(
    map((ids) => ids.subscriptionIds),
  );
  private readonly initialStudentCourses$ = this.subscriptionAndEventsIds$.pipe(
    map(({ courses }) => courses),
    startWith([]),
    shareReplay(1),
  );

  private readonly action$ = new ReplaySubject<CoursesAction>(1);
  studentCourses$ = merge(
    this.action$,
    this.initialStudentCourses$.pipe(
      map(
        (courses): CoursesAction => ({
          type: "initializeCourses",
          payload: courses,
        }),
      ),
    ),
  ).pipe(
    scan(this.coursesReducer.bind(this), [] as ReadonlyArray<Course>),
    shareReplay(1),
  );

  loading$ = this.loadingService.loading(GRADES_CONTEXT);

  testReports$ = this.subscriptionIds$.pipe(
    map((ids) =>
      ids.length > 0
        ? this.reportsService.getTeacherSubscriptionGradesReports(ids)
        : [],
    ),
  );

  setStudentId(id: number) {
    this.studentId$.next(id);
  }

  setScope(scope: EventScope): void {
    this.scopeSubject$.next(scope);
  }

  getFinalGradeForStudent(
    course: Course,
    studentId: number,
  ): FinalGrading | undefined {
    return course?.FinalGrades?.find(
      (finaleGrade) => finaleGrade.StudentId === studentId,
    );
  }

  getGradingForStudent(course: Course, studentId: number): Grading | undefined {
    return course?.Gradings?.find((grade) => grade.StudentId === studentId);
  }

  getGradingScaleOfCourse(
    course: Course,
    gradingScales: ReadonlyArray<GradingScale>,
  ) {
    return gradingScales?.find(
      (gradingScale) => gradingScale.Id === course.GradingScaleId,
    );
  }

  getGradesForStudent(
    course: Course,
    studentId: number,
    gradingScales: ReadonlyArray<GradingScale>,
  ): ValueWithWeight[] {
    return (
      course.Tests?.flatMap((test) => {
        const grade = Number(
          gradingScaleOfTest(test, gradingScales)?.Grades.find(
            (grade: Grade) =>
              grade.Id === resultOfStudent(studentId, test)?.GradeId,
          )?.Designation,
        );

        return {
          value: grade,
          weight: test.Weight,
        };
      }).filter(({ value }) => Boolean(value)) || []
    );
  }

  updateStudentCourses(test: Test) {
    this.action$.next({
      type: "updateCourses",
      payload: test,
    });
  }

  private loadCourses(
    eventIds: ReadonlyArray<number>,
  ): Observable<ReadonlyArray<Course>> {
    if (eventIds.length === 0) return of([]);

    return this.loadingService.load(
      this.coursesRestService.getCoursesForDossier(eventIds),
      { context: GRADES_CONTEXT },
    );
  }

  private loadSubscriptionAndEventIds(studentId: number): Observable<{
    subscriptionIds: ReadonlyArray<number>;
    eventIds: ReadonlyArray<number>;
    courses: ReadonlyArray<Course>;
  }> {
    return this.loadingService
      .load(this.subscriptionRestService.getSubscriptionsByStudent(studentId), {
        context: GRADES_CONTEXT,
      })
      .pipe(
        switchMap((subscriptions) =>
          this.loadCourses(
            subscriptions.map((s) => s.EventId).filter(notNull),
          ).pipe(
            switchMap((courses) =>
              this.scope$.pipe(
                map((scope) => {
                  const filteredCourses = this.filterAndSortCourses(
                    scope,
                    courses,
                  );
                  const courseIds = new Set(
                    filteredCourses.map((course) => course.Id),
                  );
                  const filteredSubscriptions = subscriptions.filter(
                    (subscription) =>
                      subscription.EventId !== null &&
                      courseIds.has(subscription.EventId),
                  );
                  return {
                    subscriptionIds: filteredSubscriptions.map((s) => s.Id),
                    eventIds: filteredSubscriptions
                      .map((s) => s.EventId)
                      .filter(notNull),
                    courses: filteredCourses,
                  };
                }),
              ),
            ),
          ),
        ),
      );
  }

  private readonly tests$ = this.studentCourses$.pipe(
    map((courses) => courses.flatMap((course) => course.Tests).filter(notNull)),
  );

  private readonly gradingScaleIds$ = combineLatest([
    this.tests$.pipe(
      map((tests) => [...tests.map((test) => test.GradingScaleId)]),
      skip(1),
    ),
    this.studentCourses$.pipe(
      map((courses) => courses.map((course) => course.GradingScaleId)),
      skip(1),
    ),
  ]).pipe(
    map(([tests, courses]) => uniq([...tests, ...courses]).filter(notNull)),
    distinctUntilChanged(isEqual),
    shareReplay(1),
  );

  gradingScales$ = this.gradingScaleIds$.pipe(
    switchMap((ids) => this.gradingScalesRestService.getListForIds(ids)),
    shareReplay(1),
  );

  private filterAndSortCourses(
    scope: EventScope,
    courses: ReadonlyArray<Course>,
  ): ReadonlyArray<Course> {
    return [...filterEventsForScope(scope, courses)].sort((a, b) =>
      a.Designation.localeCompare(b.Designation),
    );
  }

  private coursesReducer(
    state: ReadonlyArray<Course>,
    action: CoursesAction,
  ): ReadonlyArray<Course> {
    switch (action.type) {
      case "initializeCourses":
        return action.payload;
      case "updateCourses":
        return this.updateCourses([...state], action.payload);
      default:
        return state;
    }
  }

  private updateCourses(courses: Course[], updatedTest: Test): Course[] {
    return courses.map((course) => ({
      ...course,
      Tests:
        course.Tests !== null
          ? course.Tests.map((test) =>
              test.Id === updatedTest.Id ? updatedTest : test,
            )
          : null,
    }));
  }
}
