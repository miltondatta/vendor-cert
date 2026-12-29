# Certification sources and intellectual property

Date: 2026-12-29. This is a technical reading of public pages, **not legal advice**. A lawyer should confirm it before any collection or AI processing starts, for the countries the platform operates in.

## 1. Main finding

**Automatic collection cannot be the default.** Of the seven pages read, several restrict robots, and two restrict putting their content into AI tools. The design should start with people supplying documents, and allow automation per source only after its terms have been checked.

## 2. Sources checked

Pages were read on 2026-12-29. Terms change, so re-read them before relying on this table.

| Authority | What the pages say | Robots file | Suggested starting mode |
|---|---|---|---|
| **PMI** | Terms page refused automated reading (403), as did the PMP page. **Terms not verified.** A web search summary says PMI licenses reuse through a permissions process. | Allows most paths | Manual only. AI off until permission is clear. |
| **AWS** | Site terms exclude "any use of data mining, robots, or similar data gathering and extraction tools" and commercial use of the site. They state that documentation at docs.aws.amazon.com is licensed CC-BY-SA-4.0. Exam guides are on that documentation site. | Documentation site asks for a 5-second delay | Best candidate for AI-assisted extraction of the documentation version. Check that the licence covers the exam guides, and what its share-alike and credit conditions require. |
| **Microsoft Learn** | No clause on robots or AI found. Services are for "personal and non-commercial use" unless otherwise specified. A catalogue API lists certifications and exams, under Microsoft's API terms. | No restriction for general robots | Use the API for lists and changes. Study guides manually until commercial use is confirmed. |
| **Cisco** | Lists "monitoring, crawling, spamming, using bots or scripts" among prohibited uses. Content may be viewed "solely for your internal use". | Could not be read (403) | Manual only |
| **ISACA** | Prohibits robots, and says "You are prohibited from using any ISACA Content or the Services as an input into AI or AI-powered tools". Also prohibits derivative works based on its content. | Blocks PDF files; asks for a 10-second delay | Manual only. **AI not allowed** without written permission. |
| **CompTIA** | Prohibits access by "any automated program, electronic agent or bot", scraping, and passing content to third-party services "including any AI tools". Another clause concerns placing derived information in a searchable database. | Partly restricted | Manual only. **AI not allowed** without written permission. |

EC-Council, ISC2 and PeopleCert are in the catalogue but were not checked.

Notes:
- A robots file that allows a page does not override terms that forbid it.
- "Manual only" lowers the risk but does not remove it. ISACA's and CompTIA's restrictions on copying, derivative works or databases may also affect manually entered data. **This is the most important question for the lawyer.**
- Pages differ in form: the AWS guide did not load without a browser, CompTIA's Security+ page holds no blueprint details, ISACA publishes exact domain percentages, and Microsoft publishes ranges with a change table. One general scraper would not work well even where allowed.

## 3. Types of content

| Content | Risk | Policy |
|---|---|---|
| Exam facts: code, duration, number of questions, weights | Lower; facts are often treated differently from text, but contracts and database rights may still apply | Record as facts, with source and date |
| Domain and task wording | Medium: this is the authority's text | Record domain names and short titles. Do not copy long descriptions. Link to the original. |
| Whole outline documents | High if republished | Store privately as evidence. Never show or offer for download to Academies or candidates. |
| Real exam questions, including remembered ones | **Not acceptable** | Never collect, store, generate from or ask for. Block and report. |
| Official sample questions | High | Do not import |
| Commercial question banks | High | Only with a licence held by the Academy |
| Names such as PMP or CCNA | Medium | Use only as text, to say what the mock prepares for |
| Logos | High | Do not show without written permission. The logo field exists; leave it empty by default. |

### AI question generation

The platform has a question generation feature (`question-generation.service.ts`, simulated today) that can refer to an approved blueprint. CompTIA states that it "does not authorize or condone the use of artificial intelligence (AI), large language models (LLMs)" for creating exam-related study questions. **Question generation needs its own permission per authority, separate from blueprint extraction, and should be off for CompTIA.** The template library does not depend on this feature.

## 4. Existing data

The restored PMP and CCNA records are labelled as AI-extracted from PMI and Cisco pages. How those pages were read, and whether that was permitted, is not recorded in the project. Include them in the legal review and re-enter the values by hand for the pilot.

## 5. Compliant approach

1. **Rules per source, stored as data.** Collection mode, AI permission, monitoring permission, terms link, and who checked them and when. New sources start as manual only with AI off.
2. **A person supplies the document** and declares where it came from. The system records address, title, revision, retrieval date and file hash.
3. **AI runs only if the source's rule allows it.** Otherwise the reviewer types the values into a form and quotes the location.
4. **Facts, not text.** Limit quoted evidence to the short passage needed, visible to platform reviewers only.
5. **Automated reading only where allowed**, with an honest program name, low speed and respect for the robots file. Never work around a block, sign-in or CAPTCHA.
6. **No question content.** Automatic detection plus reviewer check.
7. **Clear independence notice** on every template and mock exam.
8. **A removal process.** A contact address, the ability to suspend a template at once, and a record of the request.
9. **Terms re-checked** at least yearly and whenever a source changes.
10. **Ask for permission.** For the most important authorities, a written licence or partner agreement is the strongest solution.

## 6. Questions for the lawyer

1. May exam facts be recorded manually and offered inside a paid product, for each authority?
2. May domain and task titles be reproduced word for word?
3. Is keeping a private copy of an official outline as evidence allowed?
4. Does an AI provider processing a document count as copying, or as giving it to a third party?
5. What do share-alike conditions mean for templates based on AWS documentation?
6. Which independence and trademark wording is needed, and on which screens?
7. Who is responsible when an Academy uploads protected questions? Do the Academy terms cover this?

## 7. Sources

- [AWS site terms](https://aws.amazon.com/terms/) · [AWS SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/examguides/solutions-architect-associate-03.html)
- [Microsoft Learn terms](https://learn.microsoft.com/en-us/legal/termsofuse) · [AZ-104 study guide](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-104) · [Learn catalogue API](https://learn.microsoft.com/en-us/training/support/integrations-learn-platform-api-catalog)
- [Cisco terms](https://www.cisco.com/c/en/us/about/legal/terms-conditions.html)
- [ISACA terms](https://www.isaca.org/terms-of-use) · [CISA exam content outline](https://www.isaca.org/credentialing/cisa/cisa-exam-content-outline)
- [CompTIA terms](https://www.comptia.org/en-us/legal/terms-of-use) · [CompTIA unauthorised training materials](https://www.comptia.org/en-au/resources/test-policies/unauthorized-training-materials/) · [Security+](https://www.comptia.org/en-us/certifications/security/)
- [PMI terms](https://www.pmi.org/terms) (not readable automatically; check by hand)

ISACA's and CompTIA's long terms pages were read in full only for the opening sections, which contain the clauses quoted above. The later sections were read as summaries.
