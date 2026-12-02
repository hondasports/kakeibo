import { useState, type Dispatch, type FormEvent } from "react";
import {
  extractProfileFieldErrors,
  firstNameFieldNames,
  lastNameFieldNames,
  type ClerkSignUp,
  type ClerkSignUpResult,
} from "../lib/groupInvitationClerk";
import { finalizeClerkSignUp } from "../lib/groupInvitationClerkFlow";
import type { GroupInvitationAcceptEvent } from "../lib/groupInvitationAcceptState";

type ProfileNameErrors = { firstNameError: string; lastNameError: string };

/** 必須の姓名入力だけを検証する。 */
function validateRequiredProfileNames(
  missingProfileFields: string[],
  firstName: string,
  lastName: string,
): ProfileNameErrors {
  const needsFirstName = missingProfileFields.some((field) => firstNameFieldNames.has(field));
  const needsLastName = missingProfileFields.some((field) => lastNameFieldNames.has(field));
  return {
    firstNameError: needsFirstName && !firstName.trim() ? "名を入力してください。" : "",
    lastNameError: needsLastName && !lastName.trim() ? "姓を入力してください。" : "",
  };
}

/** Clerkへ送る姓名update payloadを不足項目から作る。 */
function buildProfileUpdateParams(
  missingProfileFields: string[],
  firstName: string,
  lastName: string,
): { firstName?: string; lastName?: string } {
  return {
    ...(missingProfileFields.some((field) => firstNameFieldNames.has(field))
      ? { firstName: firstName.trim() }
      : {}),
    ...(missingProfileFields.some((field) => lastNameFieldNames.has(field))
      ? { lastName: lastName.trim() }
      : {}),
  };
}

/** 姓名入力と項目errorの状態を保持する。 */
function useInvitationProfileNameState() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [firstNameError, setFirstNameError] = useState("");
  const [lastNameError, setLastNameError] = useState("");
  return {
    firstName,
    firstNameError,
    lastName,
    lastNameError,
    setFirstName,
    setFirstNameError,
    setLastName,
    setLastNameError,
  };
}

type InvitationProfileNameState = ReturnType<typeof useInvitationProfileNameState>;

/** 入力中の項目errorを消すsetterを組み立てる。 */
function createProfileNameChangeHandlers({
  setFirstName,
  setFirstNameError,
  setLastName,
  setLastNameError,
}: InvitationProfileNameState) {
  return {
    setFirstName: (value: string) => {
      setFirstName(value);
      setFirstNameError("");
    },
    setLastName: (value: string) => {
      setLastName(value);
      setLastNameError("");
    },
  };
}

/** Clerk返却の姓名errorを各入力項目へ反映し、対象errorならtrueを返す。 */
function applyClerkProfileFieldErrors({
  error,
  setFirstNameError,
  setLastNameError,
}: {
  error: NonNullable<ClerkSignUpResult["error"]>;
  setFirstNameError: (error: string) => void;
  setLastNameError: (error: string) => void;
}) {
  // first_name / last_name のエラーは各入力項目の下に出す（全体Alertには載せない）。
  const fieldErrors = extractProfileFieldErrors(error);
  if (fieldErrors.firstName === undefined && fieldErrors.lastName === undefined) {
    return false;
  }
  if (fieldErrors.firstName !== undefined) setFirstNameError(fieldErrors.firstName);
  if (fieldErrors.lastName !== undefined) setLastNameError(fieldErrors.lastName);
  return true;
}

/** 姓名入力submit時のClerk更新・sign-up完了・状態遷移を実行するhandlerを作る。 */
function createProfileDetailsSubmit({
  dispatch,
  fallbackUrl,
  firstName,
  lastName,
  missingProfileFields,
  setFirstNameError,
  setLastNameError,
  signUp,
}: {
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  fallbackUrl: string;
  firstName: string;
  lastName: string;
  missingProfileFields: string[];
  setFirstNameError: (error: string) => void;
  setLastNameError: (error: string) => void;
  signUp: ClerkSignUp | undefined;
}) {
  return async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signUp) {
      return;
    }

    const validation = validateRequiredProfileNames(missingProfileFields, firstName, lastName);
    setFirstNameError(validation.firstNameError);
    setLastNameError(validation.lastNameError);
    if (validation.firstNameError || validation.lastNameError) {
      return;
    }

    dispatch({ type: "profileDetailsStarted" });
    try {
      const updateResult: ClerkSignUpResult = await signUp.update(
        buildProfileUpdateParams(missingProfileFields, firstName, lastName),
      );
      if (updateResult.error) {
        if (
          applyClerkProfileFieldErrors({
            error: updateResult.error,
            setFirstNameError,
            setLastNameError,
          })
        ) {
          dispatch({ type: "processingFinished" });
          return;
        }
        throw updateResult.error;
      }

      const finalized = await finalizeClerkSignUp(signUp, fallbackUrl);
      if (!finalized) {
        dispatch({ type: "profileDetailsFinalizeFailed" });
      }
    } catch (caughtError: unknown) {
      console.error(
        "[GroupInvitationAcceptPage] failed to complete invitation profile:",
        caughtError,
      );
      dispatch({ type: "profileDetailsFailed" });
    } finally {
      dispatch({ type: "processingFinished" });
    }
  };
}

/** Clerkが要求する姓名入力とsign-up完了処理を管理する。 */
export function useInvitationProfileDetails({
  signUp,
  missingProfileFields,
  fallbackUrl,
  dispatch,
}: {
  signUp: ClerkSignUp | undefined;
  missingProfileFields: string[];
  fallbackUrl: string;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
}) {
  const state = useInvitationProfileNameState();
  const changeHandlers = createProfileNameChangeHandlers(state);
  const handleProfileDetailsSubmit = createProfileDetailsSubmit({
    dispatch,
    fallbackUrl,
    firstName: state.firstName,
    lastName: state.lastName,
    missingProfileFields,
    setFirstNameError: state.setFirstNameError,
    setLastNameError: state.setLastNameError,
    signUp,
  });

  return {
    firstName: state.firstName,
    firstNameError: state.firstNameError,
    handleProfileDetailsSubmit,
    lastName: state.lastName,
    lastNameError: state.lastNameError,
    ...changeHandlers,
  };
}
