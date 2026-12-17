import { explainAssessment } from "@/agents/evidence";
import { jsonBody,respond } from "@/server/auth/http";
import { requestOwner } from "@/server/auth/request-owner";
import { evaluateStandalone } from "@/server/evidence/policy";
import { proofBody } from "@/server/evidence/prooflens";

export function POST(req:Request) {
  return respond(async()=>{
    const {reports}=proofBody.parse(await jsonBody(req));
    await requestOwner(req,true);
    const {assessment}=evaluateStandalone(reports,Date.now());
    return {assessment,explanation:explainAssessment(assessment)};
  });
}
