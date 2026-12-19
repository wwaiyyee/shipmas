import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { exactFetchQueue } from "../../src/agents/request";
vi.mock("server-only",()=>({}));

const venue = {locationId:"94f7854c-2fbf-48a2-90a6-b00534457d2a",name:"103 Coffee @ Sri Petaling",aliases:["103 Coffee Sri Petaling"]};
it("only converts a complete single-venue queue question",()=>{
  fc.assert(fc.property(fc.constantFrom(venue.name,...venue.aliases),
    fc.constantFrom("in line","in the queue","queuing"),fc.boolean(),fc.uuid(),
    (name,phrase,mention,extra)=>{
      const q=(mention?"@thehumanapi ":"")+"How many people are "+phrase+" at "+name+"?";
      expect(exactFetchQueue(q,[venue])?.locationId).toBe(venue.locationId);
      expect(exactFetchQueue(q+" identify "+extra,[venue])).toBeUndefined();
      expect(exactFetchQueue(q,[venue,{...venue,locationId:extra}])).toBeUndefined();
      expect(exactFetchQueue(q,[])).toBeUndefined();
    }));
});

it("routes recent observations and waiting questions only for approved names", () => {
  const cafe = { ...venue, aliases: ["103 Coffee"] };
  for (const q of ["Are there any recent queue observations for 103 Coffee?",
    "How many people are waiting at 103 Coffee @ Sri Petaling?"]) {
    expect(exactFetchQueue(q, [cafe])?.locationId).toBe(cafe.locationId);
    expect(exactFetchQueue(q + " Show individual scores", [cafe])).toBeUndefined();
  }
});
