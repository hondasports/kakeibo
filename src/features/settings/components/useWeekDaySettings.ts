import { api } from "../../../../convex/_generated/api";
import type { SaveFeedbackSeverity } from "../../ui/feedback";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { SelectChangeEvent } from "@mui/material";
import { getWeekEndDay } from "../../week";

/** 週の開始曜日設定の読み込み・編集・保存を管理する。 */
export function useWeekDaySettings() {
  const userProfile = useQuery(api.users.queries.getUserProfile);
  const updateWeeklyDays = useMutation(api.users.mutations.updateWeeklyDays);
  const [startDay, setStartDay] = useState(1);
  const [savedStartDay, setSavedStartDay] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    severity: SaveFeedbackSeverity;
  } | null>(null);

  const [prevUserProfile, setPrevUserProfile] = useState<typeof userProfile>(undefined);
  if (prevUserProfile !== userProfile) {
    setPrevUserProfile(userProfile);
    if (userProfile) {
      setStartDay(userProfile.weeklyStartDay ?? 1);
      setSavedStartDay(userProfile.weeklyStartDay ?? 1);
    }
  }

  const endDay = getWeekEndDay(startDay);
  const isDirty = startDay !== savedStartDay;

  const handleStartDayChange = (event: SelectChangeEvent<number>) => {
    setStartDay(Number(event.target.value));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateWeeklyDays({ weeklyStartDay: startDay, weeklyEndDay: endDay });
      setSavedStartDay(startDay);
      setFeedback({ message: "週の設定を保存しました", severity: "success" });
    } catch {
      setFeedback({ message: "週の設定を保存できませんでした", severity: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  return {
    endDay,
    feedback,
    handleSave,
    handleStartDayChange,
    isDirty,
    isSaving,
    setFeedback,
    startDay,
    userProfile,
  };
}
