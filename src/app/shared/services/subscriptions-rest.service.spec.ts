import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { buildSubscription, buildSubscriptionDetail } from "src/spec-builders";
import { buildTestModuleMetadata } from "../../../spec-helpers";
import { Subscription, SubscriptionDetail } from "../models/subscription.model";
import { SubscriptionsRestService } from "./subscriptions-rest.service";

describe("SubscriptionsRestService", () => {
  let service: SubscriptionsRestService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule(buildTestModuleMetadata({}));
    service = TestBed.inject(SubscriptionsRestService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  describe(".getSubscriptionsByStudent", () => {
    it("requests subscriptions for a student with the StudentRole restriction", () => {
      const personId = 123;

      service.getSubscriptionsByStudent(personId, "StudentRole").subscribe();

      const request = httpTestingController.expectOne(
        ({ url }) => url === "https://eventotest.api/Subscriptions/",
      );
      expect(request.request.headers.get("X-Role-Restriction")).toBe(
        "StudentRole",
      );
      expect(request.request.params.get("filter.PersonId")).toBe(
        `=${personId}`,
      );
      expect(request.request.params.get("filter.IsOkay")).toBe("=1");

      request.flush([]);
      httpTestingController.verify();
    });

    it("requests subscriptions for a student with the TeacherRole restriction", () => {
      const personId = 123;

      service.getSubscriptionsByStudent(personId, "TeacherRole").subscribe();

      const request = httpTestingController.expectOne(
        ({ url }) => url === "https://eventotest.api/Subscriptions/",
      );
      expect(request.request.headers.get("X-Role-Restriction")).toBe(
        "TeacherRole",
      );
      expect(request.request.params.get("filter.PersonId")).toBe(
        `=${personId}`,
      );
      expect(request.request.params.get("filter.IsOkay")).toBe("=1");

      request.flush([]);
      httpTestingController.verify();
    });
  });

  describe(".getSubscriptionsByCourse", () => {
    it("should get list of Subscriptions for a course", () => {
      const courseId = 9704;
      const data: ReadonlyArray<Subscription> = [
        buildSubscription(1, 11, courseId),
      ];

      const expectedUrl = `https://eventotest.api/Subscriptions/?filter.EventId==9704&fields=Id,EventId,EventDesignation,PersonId,Status,StatusId,RegistrationDate`;

      let result: ReadonlyArray<Subscription> | undefined;
      service.getSubscriptionsByCourse(courseId).subscribe((response) => {
        result = response;
      });

      httpTestingController
        .expectOne(
          ({ urlWithParams }) => urlWithParams === expectedUrl,
          expectedUrl,
        )
        .flush(data);

      httpTestingController.verify();
      expect(result).toEqual(data);
    });

    it("should get list of Subscriptions for a course with additional params", () => {
      const courseId = 9704;
      const data: ReadonlyArray<Subscription> = [
        buildSubscription(1, 11, courseId),
      ];
      const expectedUrl = `https://eventotest.api/Subscriptions/?filter.EventId==9704&filter.IsOkay==1&fields=Id,EventId,EventDesignation,PersonId,Status,StatusId,RegistrationDate`;

      let result: ReadonlyArray<Subscription> | undefined;
      service
        .getSubscriptionsByCourse(courseId, {
          "filter.IsOkay": "=1",
        })
        .subscribe((response) => {
          result = response;
        });

      httpTestingController
        .expectOne(
          ({ urlWithParams }) => urlWithParams === expectedUrl,
          expectedUrl,
        )
        .flush(data);

      httpTestingController.verify();
      expect(result).toEqual(data);
    });
  });

  describe(".getSubscriptionDetailsById", () => {
    it("should get list of SubscriptionDetails for a subscription id", () => {
      const subscriptionId = 1;
      const data: ReadonlyArray<SubscriptionDetail> = [
        buildSubscriptionDetail(1),
        buildSubscriptionDetail(2),
      ];

      const expectedUrl = `https://eventotest.api/Subscriptions/${subscriptionId}/SubscriptionDetails`;

      let result: ReadonlyArray<SubscriptionDetail> | undefined;
      service
        .getSubscriptionDetailsById(subscriptionId)
        .subscribe((response) => {
          result = response;
        });

      httpTestingController
        .expectOne(({ url }) => url === expectedUrl, expectedUrl)
        .flush(data);

      httpTestingController.verify();
      expect(result).toEqual(data);
    });
  });
});
