# Prototype Demo Guide

A frontend prototype. All data is stored in the browser, no real person signs in, and no payment, message or AI request is sent.
There are no accounts or passwords to enter.

## Before you start

1. `npm install`, then `npm run dev`, and open http://localhost:5173/.
2. Open the reviewer bar at the top ("Show tools") and use **Prototype Persona – Simulated User** to change role. The same
   roles are cards on the start page.
3. To start again, use **Reset demo data** in that bar. It deletes the changes made in this browser. It can reset one workspace or all.
4. Use one browser tab when you change roles, so every role sees the latest data.

| Role in the list | Person | Use for |
|---|---|---|
| Platform Administrator | Farida | Authorities, certifications, templates, research |
| Academy Owner | Oliver (Northwind) | Creating and publishing examinations |
| Academy Admin | Sophie (Northwind) | Reviewing and approving; the author of an examination can't approve it |
| Academy Question Author | Lucía (Northwind) | Writing questions |
| Academy Reviewer | Daniel (Northwind and Atlas) | Showing that two Academies are separate |
| Candidate | Amara | Taking examinations; has past attempts and results |
| New Candidate | Farah | A second candidate with separate records |

Say this at the start of a demo:

- Records marked **illustrative** or **sample** are made up. "Example Certification Board" is a fictional authority.
- The research is **simulated**: it replays prepared results and contacts no website or AI service.
- Real authorities are named only as examples. None of them endorses this platform, and no real template has been verified
  by a person yet.
- Roles are enforced in the browser only. This shows the intended behaviour; it isn't security.

## A. Platform Admin (Farida)

1. **Certification Management → Certification Authorities.** Open Project Management Institute. **Create authority** adds one.
2. **Certifications.** Open PMP: details, official links and its template. A new certification is always linked to one authority.
3. **Examination Templates.** Open **Sample Service Associate**: edition 2 is published, edition 1 is kept as history and is
   read-only.
4. **Review a template.** Open PMP and then the 2026 version. Look at the parameters, domains, rules, official sources and the
   verification status of each value. Correct or verify a value.
5. **Create a template.** Choose a certification without one, create a draft, add an official source, and enter parameters, domains
   (weights must total 100%) and rules.
6. **Lifecycle.** Submit for review → approve → publish. Each step lists what still blocks it. After publishing, create a new version
   and show that the published one doesn't change.
7. **Research Workspace.** Run the simulated research for PMP or CCNA. Correct a finding, then create a draft from it. For
   certifications without prepared results, the result is empty; nothing is guessed.

## B. Academy (Oliver, then Sophie)

### See finished examples first

**Examination Management → All examinations**:

- `EX-NW-21`, Standard, published on edition 1 of the sample template. Edition 2 was published later, and the examination kept edition 1.
- `EX-NW-22`, Standard, a draft on edition 2 with question selection unfinished.
- `EX-NW-01` and most others are Custom.

### Standard Certification

1. **Create examination → Standard Certification → Select a certification authority → Cisco → CCNA.**
2. No real template is published in the sample data, because no person has verified one. Either publish one as Farida, or use
   **Simulate platform publication** on this page. The history records it as a simulated review.
3. Read the central examination standard. It is read-only. Then **Use this template version → Continue to mock details**.
4. Enter a name, choose **Short practice examination** and 6 questions, and continue to the review. **Create draft examination**.
5. **Question banks** and **Select questions**: attach your own approved questions to each domain. A question that can't be used shows why.
6. **Domains**: switch a domain to **Randomized**, map a subject and set the number to draw. The versions in the pool are recorded.
7. **Question summary** and **Validate**: compare the plan with the template and fix anything listed.
8. **Eligibility**: choose *Available to all eligible candidates*, so no marketplace product is needed.
9. **Submit for review.** Switch to **Academy Admin** (Sophie), approve it in the review queue, then **Publish**.

### Custom Certification

1. **Create examination**, keep **Custom Certification**, enter a name and choose *Fixed Question Exam* or *Random Question Exam*.
2. Set up sections, rules, scoring, evaluation, attempts and availability. No authority or template is asked for.
3. Add questions or a pool, choose the eligibility, validate, submit, approve as Sophie and publish.

### Question Management

Open a question and its **Usage** tab: it lists every examination that uses it and the version. Edit an approved question: a new
version is created, and published examinations keep the old one.

### Two Academies

As Daniel, use the organization menu to switch from Northwind to Atlas. Banks, questions, examinations and figures change; nothing of the
other Academy is shown.

## C. Candidate (Amara)

1. **Explore Exams → Sample Service Associate – Practice Mock (illustrative).** It is available without any setup. The page says it is
   independent and not an official examination.
2. Get access (free), then open **My Exams → instructions**. Tick the three confirmations and start.
3. Answer, flag a question, go back, and open the review list. Refresh the page: answers are kept.
4. **Submit Examination**, confirm, and wait about 10 seconds for the simulated evaluation.
5. **Results & Reports**: open the result. It shows the score, the Academy's pass mark and the performance per domain.
6. The examination you published in part B is in Explore Exams too, Standard or Custom.
7. Switch to **New Candidate** (Farah): Amara's attempts and results aren't there.

## Version preservation in two minutes

1. Finish the sample mock as Amara and open the result.
2. As Oliver, open `EX-NW-21`, create a new version, change it, and publish it with Sophie's approval.
3. Back as Amara: the old result is unchanged and My Exams still names version 1. Explore Exams offers version 2.
