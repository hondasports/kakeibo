import { render, toPlainText } from "react-email";
import type { BuiltEmail, GroupInvitationPayload } from "../model";
import { subjectRenderers } from "../templateDefinitions";
import { GroupInvitation } from "./GroupInvitation";

export async function renderGroupInvitation(payload: GroupInvitationPayload): Promise<BuiltEmail> {
  const html = await render(<GroupInvitation {...payload} />);
  return {
    subject: subjectRenderers.group_invitation(payload),
    html,
    text: toPlainText(html),
  };
}
