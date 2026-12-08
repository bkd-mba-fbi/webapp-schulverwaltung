import { TestBed } from "@angular/core/testing";
import { type Observable, of } from "rxjs";
import { StorageService } from "src/app/shared/services/storage.service";
import {
  buildCourse,
  buildPayLoad,
  buildSubscription,
  buildTest,
} from "src/spec-builders";
import { buildTestModuleMetadata } from "src/spec-helpers";
import { Course } from "../../shared/models/course.model";
import { CoursesRestService } from "../../shared/services/courses-rest.service";
import { GradingScalesRestService } from "../../shared/services/grading-scales-rest.service";
import { LoadingService } from "../../shared/services/loading-service";
import { ReportsService } from "../../shared/services/reports.service";
import { SubscriptionsRestService } from "../../shared/services/subscriptions-rest.service";
import { MyGradesService } from "./my-grades.service";

describe("MyGradesService", () => {
  let service: MyGradesService;
  let storageService: jasmine.SpyObj<StorageService>;
  let subscriptionsRestService: jasmine.SpyObj<SubscriptionsRestService>;
  let coursesRestService: jasmine.SpyObj<CoursesRestService>;
  let reportsService: jasmine.SpyObj<ReportsService>;
  let gradingScalesRestService: jasmine.SpyObj<GradingScalesRestService>;

  beforeEach(() => {
    storageService = jasmine.createSpyObj("StorageService", ["getPayload"]);
    storageService.getPayload.and.returnValue(buildPayLoad("123"));
    subscriptionsRestService = jasmine.createSpyObj(
      "SubscriptionsRestService",
      ["getSubscriptionsByStudent"],
    );
    subscriptionsRestService.getSubscriptionsByStudent.and.returnValue(of([]));
    coursesRestService = jasmine.createSpyObj("CoursesRestService", [
      "getCoursesForMyGrades",
    ]);
    coursesRestService.getCoursesForMyGrades.and.returnValue(of([]));
    reportsService = jasmine.createSpyObj("ReportsService", [
      "getStudentSubscriptionGradesReports",
    ]);
    gradingScalesRestService = jasmine.createSpyObj(
      "GradingScalesRestService",
      ["getListForIds"],
    );
    gradingScalesRestService.getListForIds.and.returnValue(of([]));

    TestBed.configureTestingModule(
      buildTestModuleMetadata({
        providers: [
          MyGradesService,
          { provide: StorageService, useValue: storageService },
          {
            provide: SubscriptionsRestService,
            useValue: subscriptionsRestService,
          },
          { provide: CoursesRestService, useValue: coursesRestService },
          { provide: ReportsService, useValue: reportsService },
          {
            provide: GradingScalesRestService,
            useValue: gradingScalesRestService,
          },
          {
            provide: LoadingService,
            useValue: {
              loading$: of(false),
              load<T>(source$: Observable<T>): Observable<T> {
                return source$;
              },
            },
          },
        ],
      }),
    );
    service = TestBed.inject(MyGradesService);
  });

  it("creates the service and loads subscriptions for the current student", () => {
    service.studentCourses$.subscribe();

    expect(service).toBeTruthy();
    expect(
      subscriptionsRestService.getSubscriptionsByStudent,
    ).toHaveBeenCalledWith(123, "StudentRole");
  });

  describe("studentCourses$", () => {
    it("loads event courses, excludes subscriptions without an event, and sorts current courses", () => {
      subscriptionsRestService.getSubscriptionsByStudent.and.returnValue(
        of([
          buildSubscription(10, 101, 123),
          buildSubscription(11, 102, 123),
          { ...buildSubscription(12, 103, 123), EventId: null },
        ]),
      );
      const currentDate = new Date();
      const alphaCourse = {
        ...buildCourse(101, "Alpha"),
        DateTo: new Date(currentDate.getTime() + 24 * 60 * 60 * 1000),
      };
      const zetaCourse = {
        ...buildCourse(102, "Zeta"),
        DateTo: new Date(currentDate.getTime() + 24 * 60 * 60 * 1000),
      };
      const pastCourse = {
        ...buildCourse(103, "Past"),
        DateTo: new Date(currentDate.getTime() - 24 * 60 * 60 * 1000),
      };
      coursesRestService.getCoursesForMyGrades.and.returnValue(
        of([zetaCourse, pastCourse, alphaCourse]),
      );
      let courses: ReadonlyArray<Course> = [];

      service.studentCourses$.subscribe((result) => (courses = result));

      expect(
        subscriptionsRestService.getSubscriptionsByStudent,
      ).toHaveBeenCalledWith(123, "StudentRole");
      expect(coursesRestService.getCoursesForMyGrades).toHaveBeenCalledWith([
        101, 102,
      ]);
      expect(courses).toEqual([alphaCourse, zetaCourse]);

      service.setScope("past");

      expect(courses).toEqual([pastCourse]);
    });

    it("does not request courses when the student has no event subscriptions", () => {
      let courses: ReadonlyArray<Course> | undefined;

      service.studentCourses$.subscribe((result) => (courses = result));

      expect(courses).toEqual([]);
      expect(coursesRestService.getCoursesForMyGrades).not.toHaveBeenCalled();
    });
  });

  it("loads reports for the student's subscription IDs", () => {
    subscriptionsRestService.getSubscriptionsByStudent.and.returnValue(
      of([buildSubscription(10, 101, 123), buildSubscription(11, 102, 123)]),
    );
    service.testReports$.subscribe();

    expect(
      reportsService.getStudentSubscriptionGradesReports,
    ).toHaveBeenCalledWith([10, 11]);
  });

  it("loads unique grading scales used by courses and their tests", () => {
    subscriptionsRestService.getSubscriptionsByStudent.and.returnValue(
      of([buildSubscription(10, 101, 123)]),
    );
    const course = {
      ...buildCourse(101),
      DateTo: new Date(Date.now() + 24 * 60 * 60 * 1000),
      Tests: [buildTest(101, 1, [])],
    };
    coursesRestService.getCoursesForMyGrades.and.returnValue(of([course]));

    service.gradingScales$.subscribe();

    expect(gradingScalesRestService.getListForIds).toHaveBeenCalledOnceWith([
      1106, 1105,
    ]);
  });
});
