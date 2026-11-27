# OmniEd Accessibility and Inclusive Design Architecture

**Document ID:** OMNIED-ACCESSIBILITY-AND-INCLUSIVE-DESIGN-ARCHITECTURE
**Version:** 0.1.0
**Status:** Proposed for Architecture Review
**Architecture Scope:** OmniEd
**Underlying Protocol:** Universal Education Protocol (UEP)
**Owner:** OmniEd Architecture
**Approver:** OmniEd Governance Authority — not yet assigned
**Date Proposed:** 2026-11-18
**Date Decided:** Not yet decided

---

## 1. Purpose

This document defines the accessibility and inclusive design architecture governing OmniEd's applications, educational experiences, institutional workflows, communication channels, content systems and connected devices.

OmniEd MUST be usable by people with different abilities, ages, languages, educational backgrounds, devices, network conditions and interaction preferences.

Accessibility MUST be treated as a foundational system quality and MUST NOT be limited to visual interface styling.

The architecture establishes requirements for:

- Accessible interaction.
- Assistive technology compatibility.
- Inclusive learning experiences.
- Accessible educational content.
- Multilingual and multicultural experiences.
- Alternative input and output methods.
- Cognitive accessibility.
- Physical and sensory accessibility.
- Accessible offline operation.
- Institutional accommodation workflows.
- Accessibility verification and continuous improvement.

## 2. Architectural principles

The following principles are mandatory:

1. Accessibility MUST be considered throughout architecture, design, implementation, testing and operation.
2. No user MUST be excluded solely because they cannot use one interaction method.
3. Essential institutional and educational workflows MUST have accessible alternatives.
4. Accessibility MUST apply to both user interfaces and underlying workflows.
5. Accessible content MUST preserve its educational meaning.
6. Assistive technology MUST NOT be treated as an exceptional or unsupported use case.
7. Accessibility preferences MUST NOT weaken security or authorization requirements.
8. Accommodations MUST be governed, appropriately scoped and privacy-protected.
9. Accessibility MUST work across supported device and connectivity conditions.
10. Third-party integrations MUST not silently undermine the accessibility of essential workflows.

## 3. Scope

This architecture applies to:

- Learner applications.
- Parent and guardian applications.
- Teacher applications.
- Administrative applications.
- Institutional management interfaces.
- Classroom devices.
- Safeguarding interfaces.
- Assessment and examination experiences.
- Learning management interfaces.
- Financial workflows.
- Communication systems.
- Mobile and desktop applications.
- Web applications.
- APIs and developer tools where applicable.
- Exported documents and educational content.
- Third-party extensions and integrations.

Accessibility requirements apply to both primary and secondary user journeys.

## 4. Accessibility standards and conformance

OmniEd SHOULD use WCAG 2.2 Level AA as its baseline web accessibility target, subject to the applicable legal requirements and approved product conformance profile.

The platform SHOULD also consider relevant standards and practices for:

- Native mobile accessibility.
- Assistive technology interoperability.
- Accessible electronic documents.
- Captions and transcripts.
- Accessible procurement.
- Inclusive educational technology.
- Accessible physical device interaction.

A declared accessibility conformance claim MUST identify:

- Applicable standard and version.
- Conformance level.
- Product and version assessed.
- Scope of assessment.
- Supported platforms.
- Known limitations.
- Testing methods.
- Assessment date.
- Remediation status.

OmniEd MUST NOT claim full accessibility merely because an automated accessibility scanner reports no errors.

## 5. User accessibility profiles

OmniEd SHOULD support user-controlled accessibility preferences.

Possible preferences include:

- Text size.
- Display scaling.
- Contrast.
- Reduced motion.
- Color presentation.
- Captions.
- Transcript display.
- Audio description.
- Keyboard navigation.
- Preferred input method.
- Screen reader-compatible presentation.
- Simplified interface presentation.
- Reading assistance.
- Preferred language.
- Reading direction.

Accessibility preferences MUST be changeable without requiring unnecessary disclosure of a medical diagnosis.

A user MUST NOT be required to disclose a disability merely to access ordinary accessibility settings.

Personal preferences MUST NOT override institutional security, safeguarding or authorization requirements.

## 6. Visual accessibility

The interface MUST support users with different visual capabilities.

Requirements include:

- Sufficient text and non-text contrast.
- Scalable text.
- Clear focus indicators.
- Responsive layouts.
- Non-color-dependent status indicators.
- Accessible form labels.
- Meaningful icons and descriptions.
- Consistent navigation.
- Appropriate spacing and readability.
- Support for high-contrast presentation.
- Avoidance of unnecessary visual clutter.

Color MUST NOT be the only means of communicating success, failure, urgency, status or permission.

Critical alerts MUST be distinguishable through multiple appropriate signals.

## 7. Screen reader and semantic accessibility

All essential interfaces MUST expose meaningful semantic structure.

The platform MUST support:

- Accessible names.
- Roles and states.
- Heading hierarchy.
- Landmark navigation.
- Descriptive control labels.
- Accessible validation messages.
- Meaningful link text.
- Table structure.
- Dynamic content announcements.
- Appropriate focus management.

Custom interactive components MUST provide equivalent accessible behavior.

A visual control MUST NOT become inaccessible merely because it is implemented using a custom component or animation framework.

Dynamic notifications MUST be announced appropriately without overwhelming users with repeated or unnecessary announcements.

## 8. Keyboard and alternative input

Essential workflows MUST be operable without requiring a mouse or touchscreen gesture.

The platform MUST support:

- Keyboard navigation.
- Visible keyboard focus.
- Logical focus order.
- Keyboard-operable controls.
- Escape and cancellation behavior where appropriate.
- No keyboard traps.
- Alternative interaction for complex gestures.
- Appropriate support for switch devices and alternative input tools.

Time-limited interactions MUST provide appropriate accommodation where legally and operationally possible.

Security-sensitive actions MAY require additional verification, but MUST provide an accessible method of completing that verification.

## 9. Hearing accessibility

Audio-dependent information MUST have an accessible alternative where required.

The platform SHOULD support:

- Captions.
- Transcripts.
- Text alternatives for audio announcements.
- Visual equivalents of important sounds.
- Accessible meeting and classroom communication.
- Sign-language content where institutionally required.
- Caption controls and presentation settings.

Critical safeguarding or emergency alerts MUST NOT rely exclusively on sound.

Audio notifications MUST NOT be the only method of communicating an important institutional decision or required action.

## 10. Cognitive and learning accessibility

OmniEd MUST support different cognitive and learning needs.

The platform SHOULD provide:

- Clear and consistent navigation.
- Plain-language instructions.
- Predictable interaction patterns.
- Manageable information density.
- Clear task progress.
- Error prevention and recovery.
- Flexible learning presentation.
- Optional reading assistance.
- Reduced-distraction presentation.
- Appropriate time extensions where authorized.
- Clear distinction between required and optional actions.

The platform MUST avoid assuming that all learners process information, complete tasks or demonstrate understanding in the same way.

Simplified presentation MUST NOT remove essential educational information or alter the authoritative meaning of an assessment.

## 11. Motor and physical accessibility

OmniEd MUST support alternative physical interaction methods.

Requirements include:

- Adequate interactive target sizes.
- Keyboard access.
- Avoidance of unnecessary precision gestures.
- Alternative methods for drag-and-drop operations.
- Flexible interaction timing.
- Accessible device controls.
- Support for assistive switches where applicable.
- Clear interaction feedback.
- Avoidance of unnecessary repeated physical actions.

Critical workflows MUST NOT require an inaccessible interaction method when a safe alternative is reasonably available.

## 12. Language, literacy and cultural inclusion

Accessibility MUST integrate with OmniEd's localization architecture.

The platform SHOULD support:

- Multiple languages.
- Right-to-left scripts.
- Plain-language presentation.
- Localized instructions.
- Read-aloud support.
- Translation assistance.
- Language-aware search.
- Accessible multilingual educational content.
- Alternative text for culturally specific visual content.

Translations MUST preserve the original meaning and identify the source and version.

Machine translation MUST NOT silently replace authoritative educational or institutional content where human review is required.

## 13. Educational accessibility and accommodations

OmniEd MUST support institutionally governed learning accommodations.

Possible accommodations include:

- Extended assessment time.
- Alternative assessment formats.
- Assistive technology.
- Accessible learning materials.
- Alternative communication methods.
- Modified presentation.
- Accessible examination environments.
- Additional instructional support.

An accommodation MUST identify:

- Applicable learner.
- Issuing or approving authority.
- Scope.
- Applicable course, assessment or workflow.
- Effective period.
- Restrictions.
- Review requirements.
- Evidence and provenance.

The platform MUST distinguish an accommodation from a general user preference.

Sensitive accommodation information MUST receive appropriate privacy classification and access controls.

Teachers MUST receive only the information necessary to implement authorized accommodations.

A platform administrator MUST NOT independently establish, remove or alter an institutionally approved accommodation.

## 14. Assessment and examination accessibility

Assessment accessibility MUST preserve the validity and integrity of the assessment.

OmniEd MUST support configurable assessment accommodations while preserving:

- Assessment identity.
- Applicable framework.
- Approved accommodation.
- Effective period.
- Assessment conditions.
- Responsible authority.
- Result provenance.
- Moderation and approval history.

Accessibility accommodations MUST NOT automatically be interpreted as academic misconduct or invalid assessment behavior.

Where a specific assessment cannot support a requested accommodation, the institution MUST provide an accountable review and an appropriate alternative where permitted.

## 15. Accessible safeguarding and emergency operations

Safeguarding workflows MUST be accessible without weakening safety requirements.

OmniEd MUST support multiple appropriate notification methods.

Critical safeguarding alerts SHOULD provide combinations of:

- Persistent visual indicators.
- Appropriate audio signals.
- Textual descriptions.
- Accessible staff interfaces.
- Alternative notification channels.
- Escalation mechanisms.

The mandatory physical safeguarding requirements established by UEP MUST remain intact.

Accessibility settings MUST NOT disable required safeguarding alerts.

A user preference to reduce motion, mute ordinary notifications or change display contrast MUST NOT suppress mandatory safety information.

## 16. Accessibility across devices and connectivity conditions

OmniEd MUST provide accessible experiences across supported:

- Desktop devices.
- Mobile devices.
- Tablets.
- Classroom terminals.
- Assistive devices.
- Shared institutional devices.
- Offline-capable environments.

Offline operation MUST preserve accessible presentation and interaction where the supported device can provide them.

An offline user MUST receive clear information about:

- Local persistence.
- Synchronization status.
- Pending submissions.
- Failed operations.
- Required reconnection.
- Unconfirmed institutional acceptance.

Accessibility MUST NOT create misleading confirmation states.

## 17. Privacy and accessibility data

Accessibility-related information MUST be protected.

OmniEd MUST distinguish:

- User accessibility preferences.
- Institutionally approved accommodations.
- Sensitive medical or diagnostic evidence.
- Operational implementation instructions.
- Assessment-specific accommodation records.

The platform SHOULD avoid collecting diagnostic details when an operational accommodation can be implemented without them.

Access MUST be purpose-limited.

Retention MUST follow applicable privacy and institutional requirements.

Accessibility information MUST NOT be exposed through ordinary organizational directory or reporting access.

## 18. Accessible content architecture

Educational and institutional content SHOULD support accessible authoring and distribution.

The platform SHOULD support:

- Structured headings.
- Descriptive links.
- Alternative text.
- Captions.
- Transcripts.
- Accessible tables.
- Semantic document structure.
- Tagged PDF where applicable.
- Accessible presentations.
- Keyboard-accessible learning activities.
- Accessible multimedia controls.

Content creators SHOULD receive accessibility guidance and validation before publication.

Third-party content MUST be identified and its accessibility limitations made visible where known.

## 19. Third-party integrations and extensions

Third-party applications MUST declare relevant accessibility capabilities and limitations.

OmniEd MUST NOT permit an extension to bypass essential accessibility requirements for protected institutional workflows.

Integration contracts SHOULD identify:

- Supported interaction methods.
- Assistive technology compatibility.
- Language support.
- Keyboard support.
- Accessibility limitations.
- Alternative workflows.
- Applicable conformance evidence.

An extension MUST NOT silently make an otherwise accessible workflow inaccessible.

## 20. Accessibility verification

Verification MUST combine automated and human evaluation.

Required verification methods SHOULD include:

- Automated accessibility testing.
- Keyboard-only testing.
- Screen reader testing.
- Contrast testing.
- Zoom and reflow testing.
- Mobile accessibility testing.
- Caption and transcript review.
- Cognitive usability evaluation.
- Assistive technology compatibility testing.
- Testing with people who have relevant lived experience.

Automated testing MUST NOT be treated as sufficient evidence of accessibility.

## 21. Mandatory negative verification scenarios

Implementations MUST verify that:

1. Essential workflows cannot be completed only with a mouse.
2. Color is not the only indicator of critical status.
3. Important alerts are not communicated exclusively through sound.
4. Dynamic interfaces do not permanently lose keyboard focus.
5. Screen readers receive meaningful control names and state changes.
6. Reduced-motion preferences do not remove essential information.
7. Accessibility preferences cannot suppress mandatory safeguarding alerts.
8. User preferences cannot silently override approved institutional accommodations.
9. Sensitive accommodation information is not visible to unauthorized staff.
10. An inaccessible third-party extension cannot bypass protected workflow requirements.
11. Offline workflows clearly distinguish local persistence from institutional acceptance.
12. Localized or translated content does not silently change authoritative assessment meaning.
13. Time-limited workflows provide applicable accommodation.
14. An accommodation cannot be altered without authorized evidence.
15. Accessibility settings do not weaken authentication or authorization.

## 22. Accessibility governance

OmniEd MUST establish accountable accessibility governance.

The governance process SHOULD define:

- Accessibility ownership.
- Design review requirements.
- Accessibility acceptance criteria.
- Content publication requirements.
- Third-party accessibility review.
- Defect severity.
- Remediation timelines.
- Exception approval.
- Conformance reporting.
- Continuous improvement.

Accessibility exceptions MUST be documented, justified, scoped and time-bounded.

An exception MUST NOT be used to bypass mandatory legal, safeguarding or UEP requirements.

## 23. Dependencies and related architecture

This architecture depends on:

- UEP Constitution.
- UEP Authorization and Policy Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Safeguarding Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-003.
- UEP-ADR-005.
- UEP-ADR-009.
- UEP-ADR-011.
- UEP-ADR-013.
- UEP-ADR-014.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Learning, Curriculum and Instructional Delivery Architecture.
- OmniEd Assessment, Academic Records and Qualifications Architecture.
- OmniEd Communications and Notifications Architecture.
- OmniEd Design System and User Experience Architecture.

## 24. Open governance questions

1. Which accessibility conformance targets are mandatory for every OmniEd interface?
2. Which supported assistive technologies form the initial verification baseline?
3. What accessibility evidence must third-party vendors provide?
4. Which accommodations require independent institutional approval?
5. How should institutions manage conflicting accommodation and examination-integrity requirements?
6. What accessibility requirements apply to physical classroom devices?
7. What accessibility remediation timelines apply to critical defects?
8. Which accessibility features must function without an internet connection?
9. What evidence is required before claiming accessibility conformance?
10. Who owns accessibility governance across OmniEd domains?

## 25. Approval and change control

This document is proposed for architecture review.

Approval requires:

- UEP compatibility review.
- Accessibility specialist review.
- Security and privacy review.
- Safeguarding review.
- Educational domain review.
- Cross-document consistency verification.
- Conformance test coverage.
- Formal governance approval.

No approval is implied by this draft.

## 26. Final architectural rule

**Accessibility is a fundamental property of OmniEd's architecture. Every person must have an appropriately accessible means of participating in essential educational and institutional workflows without weakening security, privacy, safeguarding, institutional authority or educational integrity.**