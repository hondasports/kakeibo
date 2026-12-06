import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "react-email";
import type { GroupInvitationPayload } from "../model";

export function GroupInvitation(payload: GroupInvitationPayload) {
  const { invitationUrl, groupName, inviterName, expiresInDays } = payload;
  const groupInvitationLine = `Suzumemo（スズメモ）のグループ「${groupName}」への招待が届いています。`;
  const preview = inviterName
    ? `${inviterName}さんから${groupName}への招待が届いています`
    : groupInvitationLine;
  const invitationLine = inviterName
    ? `${inviterName}さんから、${groupInvitationLine}`
    : groupInvitationLine;
  const expiryLine = `下のボタンから招待を確認してください。招待の有効期限は${expiresInDays}日間です。`;
  return (
    <Html lang="ja">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ fontFamily: "sans-serif", backgroundColor: "#f6f6f6" }}>
        <Container style={{ backgroundColor: "#ffffff", padding: "24px" }}>
          <Heading as="h1">Suzumemoのグループへのご招待</Heading>
          <Section>
            <Text>{invitationLine}</Text>
            <Text>{expiryLine}</Text>
          </Section>
          <Section>
            <Button
              href={invitationUrl}
              style={{ padding: "12px 24px", backgroundColor: "#111827", color: "#ffffff" }}
            >
              招待を確認する
            </Button>
          </Section>
          <Section>
            <Text style={{ fontSize: "12px" }}>
              ボタンが開けない場合は、次のURLをブラウザに貼り付けてください。
              <br />
              <Link href={invitationUrl}>{invitationUrl}</Link>
            </Text>
          </Section>
          <Section>
            <Text style={{ color: "#6b7280", fontSize: "12px" }}>
              このメールに心当たりがない場合は、破棄してください。登録やグループへの参加は完了しません。
              © Suzumemo
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
