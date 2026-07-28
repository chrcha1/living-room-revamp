const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const categories = ['Art', 'Frames', 'Lighting', 'Textiles', 'Plants', 'Furniture', 'Hardware', 'Printing', 'Other'];

const responseSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    products: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          url: { type: 'string' },
          asin: { type: 'string' },
          title: { type: 'string' },
          vendor: { type: 'string' },
          category: { type: 'string', enum: categories },
          price: { type: 'number' },
          image_url: { type: 'string' },
          dimensions: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['url', 'asin', 'title', 'vendor', 'category', 'price', 'image_url', 'dimensions', 'notes'],
      },
    },
    analysis: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string' },
        recommendations: {
          type: 'array',
          minItems: 3,
          maxItems: 6,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string' },
              category: { type: 'string', enum: categories },
              priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
              reason: { type: 'string' },
              search_query: { type: 'string' },
            },
            required: ['title', 'category', 'priority', 'reason', 'search_query'],
          },
        },
      },
      required: ['summary', 'recommendations'],
    },
  },
  required: ['products', 'analysis'],
};

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) return jsonResponse({ error: 'OPENAI_API_KEY is not configured.' }, 500);

  try {
    const body = await request.json();
    const urls = normalizeUrls(body.urls);
    if (!urls.length) return jsonResponse({ error: 'Add at least one valid product URL.' }, 400);

    const existingItems = Array.isArray(body.existingItems)
      ? body.existingItems.slice(0, 80).map(normalizeExistingItem)
      : [];

    const openAIResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: Deno.env.get('OPENAI_MODEL') || 'gpt-5.6-luna',
        store: false,
        reasoning: { effort: 'low' },
        tools: [{ type: 'web_search' }],
        instructions: [
          'You analyze product links for a practical living-room planning app.',
          'Use web search to identify each linked product, including searches for an Amazon ASIN when direct pages are unavailable.',
          'Never invent a title, price, image URL, dimensions, or feature. Use an empty string or 0 when a detail cannot be verified.',
          'Return exactly one product record per submitted URL and preserve the submitted URL in that record.',
          'Classify each product using only the supplied categories.',
          'Then assess the complete room list. Recommend only concrete missing items that complement what is already present.',
          'The room direction is warm, personal, practical, art- and music-friendly, with warm low lighting, textured fabrics, dark wood, plants, rust, olive, and licensed Peruvian or Indigenous art.',
          'Avoid generic style filler, duplicate products, and vague advice. Keep the summary and each reason short and plain.',
        ].join(' '),
        input: JSON.stringify({ urls, existingItems }),
        text: {
          format: {
            type: 'json_schema',
            name: 'room_product_analysis',
            strict: true,
            schema: responseSchema,
          },
          verbosity: 'low',
        },
        max_output_tokens: 4500,
      }),
    });

    const responseBody = await openAIResponse.json();
    if (!openAIResponse.ok) {
      const message = responseBody?.error?.message || 'OpenAI product analysis failed.';
      return jsonResponse({ error: message }, openAIResponse.status);
    }

    const outputText = extractOutputText(responseBody);
    if (!outputText) return jsonResponse({ error: 'OpenAI returned no structured product data.' }, 502);
    return jsonResponse(JSON.parse(outputText));
  } catch (error) {
    console.error(error);
    return jsonResponse({ error: error instanceof Error ? error.message : 'Product analysis failed.' }, 500);
  }
});

function normalizeUrls(value: unknown) {
  if (!Array.isArray(value)) return [];
  const urls = value
    .slice(0, 12)
    .map(item => String(item || '').trim())
    .filter(item => /^https?:\/\//i.test(item) && item.length <= 2000);
  return [...new Set(urls)];
}

function normalizeExistingItem(value: Record<string, unknown>) {
  return {
    title: String(value?.title || '').slice(0, 240),
    category: String(value?.category || '').slice(0, 60),
    status: String(value?.status || '').slice(0, 60),
    room_zone: String(value?.room_zone || '').slice(0, 120),
    notes: String(value?.notes || '').slice(0, 600),
  };
}

function extractOutputText(response: Record<string, unknown>) {
  const output = Array.isArray(response.output) ? response.output : [];
  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];
    const textPart = content.find(part => part?.type === 'output_text' && typeof part.text === 'string');
    if (textPart) return textPart.text;
  }
  return '';
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
