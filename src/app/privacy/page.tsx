export const metadata = { title: "Privacy Policy | WorkTrack HRMS", description: "Privacy information for the WorkTrack employee application." };

export default function PrivacyPolicyPage() {
  return <main style={{ maxWidth: 860, margin: "40px auto", padding: "0 20px", color: "#142D45", fontFamily: "Arial, sans-serif", lineHeight: 1.65 }}>
    <h1>WorkTrack HRMS – Privacy Policy</h1>
    <p><strong>Effective date:</strong> To be set by the company before public release.</p>
    <p>WorkTrack is an employee application operated by the employer that provides attendance, leave, HR communication, employee profile and company information services. The employer must replace this template with its legal entity name and contact details before publishing the app.</p>
    <h2>Information processed</h2>
    <p>The service may process employee identity and contact details, employment details, attendance and leave records, HR messages, documents supplied to HR, and notification device tokens. Sensitive fields such as PAN, Aadhaar and bank account details must be restricted to authorized HR/Admin roles and protected by server-side encryption and access controls.</p>
    <h2>Location</h2>
    <p>The mobile app requests foreground location permission only when an employee chooses to check in or check out. The location is sent to the employer's WorkTrack server to verify the configured office geofence and is attached to the corresponding attendance event. WorkTrack is not designed to continuously track employee location in the background.</p>
    <h2>Use and sharing</h2>
    <p>Information is used to operate employee attendance, leave administration, HR workflows, company communication, security and statutory employment processes. Access is limited by the employee's role and reporting relationship. The employer is responsible for its lawful basis, retention periods, employee notices and any disclosures required by applicable law.</p>
    <h2>Security and retention</h2>
    <p>Session tokens are stored securely on supported devices. The employer should configure HTTPS, database backups, secure document storage, encryption keys, access reviews and a documented retention/deletion schedule. Employment and statutory records may be retained as required by law and company policy.</p>
    <h2>Employee requests and contact</h2>
    <p>Employees can contact their HR department through the in-app HR inbox for access, correction, retention or deletion questions. Replace this paragraph with the employer's verified privacy contact email and postal address before store submission.</p>
    <h2>Changes</h2>
    <p>The employer should update this policy whenever the service, data use, vendors or legal requirements change.</p>
  </main>;
}
