export const UNIVERSAL_EXPERIENCE_ORCHESTRATOR_VERSION = "v1";

export function createUniversalExperienceOrchestrator({
  identityAndInstitutions,
  learningAndTeaching,
  assessmentAndRecords,
  safeguardingAndTransportation,
} = {}) {
  if (
    !identityAndInstitutions ||
    !learningAndTeaching ||
    !assessmentAndRecords ||
    !safeguardingAndTransportation
  ) {
    throw new Error(
      "ORCHESTRATOR_SLICE_MISSING: identityAndInstitutions, learningAndTeaching, assessmentAndRecords, and safeguardingAndTransportation are required."
    );
  }

  return Object.freeze({
    async executeInstitutionalOnboarding({
      adminActor,
      tenantId,
      institutionId,
      term,
      educatorMember,
      learnerMember,
      authorizedGuardian,
    }) {
      const configuredTerm = await identityAndInstitutions.configureAcademicTerm({
        actor: adminActor,
        tenant_id: tenantId,
        institution_id: institutionId,
        term_id: term.term_id,
        label: term.label,
        starts_on: term.starts_on,
        ends_on: term.ends_on,
      });

      const educator = await identityAndInstitutions.registerMembership({
        actor: adminActor,
        tenant_id: tenantId,
        institution_id: institutionId,
        target_actor_id: educatorMember.actor_id,
        role: educatorMember.role ?? "EDUCATOR",
      });

      const learner = await identityAndInstitutions.registerMembership({
        actor: adminActor,
        tenant_id: tenantId,
        institution_id: institutionId,
        target_actor_id: learnerMember.actor_id,
        role: learnerMember.role ?? "LEARNER",
      });

      const guardian = await safeguardingAndTransportation.registerAuthorizedGuardian({
        context: {
          tenant_id: tenantId,
          institution_id: institutionId,
          actor_ref: adminActor.actor_ref || adminActor.actor_id,
        },
        mode: "ONLINE",
        custody: {
          custody_id: authorizedGuardian.custody_id,
          learner_ref: learnerMember.actor_id,
          guardian_ref: authorizedGuardian.guardian_ref,
          relationship: authorizedGuardian.relationship,
        },
      });

      return Object.freeze({
        term: configuredTerm,
        educator,
        learner,
        guardian,
      });
    },

    async executeEducatorDailyWorkflow({
      context,
      lesson,
      attendanceMarks = [],
      mode = "ONLINE",
    }) {
      const publishedLesson = await learningAndTeaching.publishLessonPlan({
        context,
        lesson,
        mode,
      });

      const recordedMarks = [];
      for (const mark of attendanceMarks) {
        const res = await learningAndTeaching.recordAttendanceMark({
          context,
          mark,
          mode,
        });
        recordedMarks.push(res);
      }

      return Object.freeze({
        lesson: publishedLesson,
        attendance_marks: Object.freeze(recordedMarks),
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    async executeLearnerOfflineProgressAndAssessment({
      context,
      checkpoint,
      evaluation,
    }) {
      const mastery = await learningAndTeaching.recordMasteryCheckpoint({
        context,
        mode: "OFFLINE",
        checkpoint,
      });

      const assessment = await assessmentAndRecords.recordAssessmentEvaluation({
        context,
        mode: "OFFLINE",
        evaluation,
      });

      return Object.freeze({
        mastery,
        assessment,
        authoritative_acceptance: false,
      });
    },

    async executeOfficialGradingAndCredentialing({
      context,
      transcriptEntry,
      credential = null,
    }) {
      const transcript = await assessmentAndRecords.appendTranscriptEntry({
        context,
        mode: "ONLINE",
        entry: transcriptEntry,
      });

      let issuedCredential = null;
      if (credential) {
        issuedCredential = await assessmentAndRecords.issueCredential({
          context,
          mode: "ONLINE",
          credential,
        });
      }

      return Object.freeze({
        transcript,
        credential: issuedCredential,
        authoritative_acceptance: true,
      });
    },

    async executeFamilyDismissalHandover({
      context,
      handover,
      mode = "ONLINE",
    }) {
      return safeguardingAndTransportation.verifyAndRecordHandover({
        context,
        handover,
        mode,
      });
    },

    getLearnerUnifiedSummary({ tenantId, institutionId, learnerRef, credentialId = null }) {
      const progress = learningAndTeaching.listLearnerProgress({
        tenantId,
        institutionId,
        learnerRef,
      });
      const transcript = assessmentAndRecords.getTranscript({
        tenantId,
        institutionId,
        learnerRef,
      });
      const handovers = safeguardingAndTransportation.listHandoverEvents({
        tenantId,
        institutionId,
        learnerRef,
      });
      const credentialVerification = credentialId
        ? assessmentAndRecords.verifyCredential({
            tenantId,
            institutionId,
            credentialId,
          })
        : null;

      return Object.freeze({
        learner_ref: learnerRef,
        progress_checkpoints: progress,
        transcript_entries: transcript,
        handover_events: handovers,
        credential_verification: credentialVerification,
      });
    },
  });
}
