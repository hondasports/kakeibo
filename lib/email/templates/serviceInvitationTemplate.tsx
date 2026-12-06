import { render, toPlainText } from "react-email";
import type { BuiltEmail, ServiceInvitationPayload } from "../model";
import { subjectRenderers } from "../templateDefinitions";
import { ServiceInvitation } from "./ServiceInvitation";

export async function renderServiceInvitation(
  payload: ServiceInvitationPayload,
): Promise<BuiltEmail> {
  const html = await render(<ServiceInvitation {...payload} />);
  return {
    subject: subjectRenderers.service_invitation(payload),
    html,
    text: toPlainText(html),
  };
}
