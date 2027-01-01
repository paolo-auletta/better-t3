import { createContext } from "react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { DraftId } from "~/composerDraftStore";
import type { SendAnnotation } from "~/components/annotation/regionAnnotation";

export interface MediaAnnotationDestination {
  readonly target: ScopedThreadRef | DraftId;
  readonly environmentId: EnvironmentId;
  readonly projectId?: ProjectId | undefined;
  readonly onSend?: SendAnnotation | undefined;
}

export const MediaAnnotationContext = createContext<MediaAnnotationDestination | null>(null);
