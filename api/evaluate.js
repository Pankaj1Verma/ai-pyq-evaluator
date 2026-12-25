export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server par API Key set nahi hai.' });
  }

  try {
    const { question, maxMarks, rubric, activeTab, textAnswer, imageBase64, imageMimeType } = req.body;

    const prompt = `You are a strict university exam evaluator.
Question: ${question}
Maximum Marks: ${maxMarks}
${rubric ? `Marking Scheme / Key Points: ${rubric}` : ''}

Evaluate the student's answer accurately. If an image is provided, read the handwritten text carefully first.
Return ONLY a valid JSON object matching this exact schema:
{
  "score": number,
  "strengths": ["string", "string"],
  "missing_points": ["string", "string"],
  "improvement_tips": "string",
  "model_answer": "string"
}`;

    const parts = [{ text: prompt }];

    if (activeTab === 'text') {
      parts.push({ text: `Student's Typed Answer:\n${textAnswer}` });
    } else {
      parts.push({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64
        }
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json'
          }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || 'Gemini API failed.' });
    }

    const rawJson = data.candidates[0].content.parts[0].text;
    const result = JSON.parse(rawJson);
    return res.status(200).json(result);

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
