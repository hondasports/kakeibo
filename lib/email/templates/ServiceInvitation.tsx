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
import type { ServiceInvitationPayload } from "../model";

export function ServiceInvitation({ invitationUrl, expiresInDays }: ServiceInvitationPayload) {
  return (
    <Html lang="ja">
      <Head />
      <Preview>Suzumemoへご招待します</Preview>
      <Body style={{ fontFamily: "sans-serif", backgroundColor: "#f6f6f6" }}>
        <Container style={{ backgroundColor: "#ffffff", padding: "24px" }}>
          <Heading as="h1">Suzumemoへのご招待</Heading>
          <Section>
            <Text>Suzumemo（スズメモ）の管理者から、ご利用の招待が届いています。</Text>
            <Text>
              下のボタンから、Googleアカウントで登録してください。招待の有効期限は{expiresInDays}
              日間です。
            </Text>
          </Section>
          <Section>
            <Button
              href={invitationUrl}
              style={{ padding: "12px 24px", backgroundColor: "#111827", color: "#ffffff" }}
            >
              招待を受け入れる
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
              このメールに心当たりがない場合は、破棄してください。登録は完了しません。 © Suzumemo
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
