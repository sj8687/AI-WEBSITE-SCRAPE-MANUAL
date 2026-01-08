// import axios from 'axios';
// import * as cheerio from 'cheerio';
// import dotenv from 'dotenv';
// import OpenAI from 'openai';
// import {ChromaClient} from 'chromadb'

// dotenv.config();

// const openai = new OpenAI({
//   apiKey: '',
// });

// const Chroma = new ChromaClient({path: 'http://localhost:8000'});
// Chroma.heartbeat();

// const WEB_COLLECTION = `WEB_SCAPED_DATA_COLLECTION-1`

// async function scapeWebpage(url = '') {
//     const {data} = await axios.get(url);
//     const $ = cheerio.load(data)

//     const pageHead = $('head').html();
//     const pageBody = $('body').html();
    
//     let internalLinks = [];
//     let externalLinks = [];

//     $('a').each((_, el)=> {
//         const link = $(el).attr('href');
//         if(link.startsWith('http') || link.startsWith('https')){
//             externalLinks.push(link);
//         } else {
//             internalLinks.push(link)
//         }
        
//     })

//      return {head: pageHead, body: pageBody, internalLinks, externalLinks};

// }



// async function generateVectorEmbeddings({text}) {
//     const embedding = await openai.embeddings.create({
//         model: 'text-embedding-3-small',
//         input: text,
//         encoding_format: 'float'
//     });

//     return embedding.data[0].embedding;
// }



// async function insertIntoDB({ embedding, url, body='', head}){
//     const collection = await Chroma.getOrCreateCollection({
//         name: WEB_COLLECTION,
//     });

//     await collection.add({
//         ids: [url],
//         embeddings: [embedding],
//         metadatas: [{url, body, head}]
//     })
// }


// async function ingest(url = '') {
//     console.log(`Ingesting ${url}`);
    
//     const {head, body, internalLinks} = await scapeWebpage(url);
//     const bodyChunks = chunkText(body,2000);

//     const headEmbedding = await generateVectorEmbeddings({text: head});
//     await insertIntoDB({embedding: headEmbedding, url});

//     for (const chunk of bodyChunks) {
//         const bodyEmbedding = await generateVectorEmbeddings({text: chunk});
//         await insertIntoDB({embedding: bodyEmbedding, url, body: chunk, head});
//     }

//     for (const link of internalLinks) {
//         const _url = `${url}${link}`;
//         await ingest(_url);
//     }

//    console.log(`Ingesting Success ${url}`);

// }


// async function chat(question = '') {
//     const questionEmbedding = await generateVectorEmbeddings({text: question});

//     const collection = await Chroma.getOrCreateCollection({
//         name: WEB_COLLECTION,
//     });

//     const collectionResult = await collection.query({
//         nResults: 1,
//         queryEmbeddings: questionEmbedding,
//     });

//     const body = collectionResult.metadatas[0].
//     map((e) => e.body)
//     .filter((e)=> e.trim() !== '' && !!e);

//     const url = collectionResult.metadatas[0].
//     map((e) => e.url)
//     .filter((e)=> e.trim() !== '' && !!e);


//     const response = await openai.chat.completions.create({
//         model: 'gpt-4o',
//         messages: [
//             {
//                 role: 'system',
//                 content: `you are an AI support agent expert in providing support to users on behalf of a webpage. given the context about page content , reply the user on behalf of the webpage. if you don't know the answer, just say you don't know. never make up an answer.`
//             },
//             {
//                 role: 'user',
//                 content:`
//                 Query: ${question}\n\n
//                 URLs: ${url.join(',')}
//                 Retrieved Context: ${body.join(', ')}
//                 `,
//             }
//         ]
//     });

//     console.log({
//         message:`🤖: ${response.choices[0].message.content}`,
//         url:url[0]
//     });
    
// }


// chat('What is the purpose of this website?')


// // we call ingest only once per website to store vectors in db(chromadb)
// ingest('https://virajmultipurposehall.site').then(console.log);


// function chunkText(text, chunkSize) {
//     if(!text || chunkSize <=0) return [];

//     const words = text.split(/\s+/);
//     const chunks = [];

//     for (let i = 0; i < words.length; i += chunkSize){
//         chunks.push(words.slice(i,i + chunkSize).join(' '));
//     }

//     return chunks;
// }













import axios from "axios";
import * as cheerio from "cheerio";
import dotenv from "dotenv";
import OpenAI from "openai";
import { ChromaClient } from "chromadb";
import { pipeline } from "@xenova/transformers";

dotenv.config();

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const COLLECTION_NAME = "WEB_SCRAPED_DATA_COLLECTION";
const START_URL = "https://www.virajmultipurposehall.site";


const openai = new OpenAI({
  apiKey: GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

const chroma = new ChromaClient({
  path: "http://localhost:8000",
});
await chroma.heartbeat();


let embedder = null;

async function generateVectorEmbeddings({ text }) {
  if (!embedder) {
    embedder = await pipeline(
      "feature-extraction",
      "Xenova/all-MiniLM-L6-v2"
    );
  }

  const output = await embedder(text, {
    pooling: "mean",
    normalize: true,
  });

  return Array.from(output.data);
}



function chunkText(text, size = 200) {
  if (!text) return [];
  const words = text.split(/\s+/);
  const chunks = [];

  for (let i = 0; i < words.length; i += size) {
    chunks.push(words.slice(i, i + size).join(" "));
  }
  return chunks;
}

function joinUrl(base, path) {
  try {
    return new URL(path, base).toString();
  } catch {
    return null;
  }
}


async function scrapeWebpage(url) {
  const response = await axios.get(url, {
    validateStatus: () => true,
  });

  // if (response.status !== 200) {
  //   console.log(`Skipping ${url} (status ${response.status})`);
  //   return null;
  // }

  const $ = cheerio.load(response.data);

  // const title = $("title").text().toLowerCase();
  // if (title.includes("404")) {
  //   console.log(`Skipping 404 page ${url}`);
  //   return null;
  // }

  // const robots = $('meta[name="robots"]').attr("content") || "";
  // if (robots.includes("noindex")) {
  //   console.log(`Skipping noindex page ${url}`);
  //   return null;
  // }

  const headText = $("head")
    .text()
    .replace(/\s+/g, " ")
    .trim();

  const bodyText = $("body")
    .find("script, style, noscript")
    .remove()
    .end()
    .text()
    .replace(/\s+/g, " ")
    .trim();


    // console.log("headText------------------",headText);
    // console.log("bodytext---------------",bodyText);
    
    

  if (!bodyText) return null;

  const internalLinks = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (href && href.startsWith("/")) {
      internalLinks.push(href);
    }
  });

  return { headText, bodyText, internalLinks };
}


async function insertIntoDB({ embedding, document, url, type }) {
  const collection = await chroma.getOrCreateCollection({
    name: COLLECTION_NAME,
    embeddingFunction: null,
  });

  await collection.add({
    ids: [`${url}-${type}-${Date.now()}`],
    embeddings: [embedding],
    documents: [document],
    metadatas: [
      {
        url: String(url),
        type: String(type),
      },
    ],
  });
}


const visited = new Set();

async function ingest(url) {
  if (!url || visited.has(url)) return;
  visited.add(url);

  // console.log(`Ingesting ${url}`);
  const page = await scrapeWebpage(url);
  if (!page) return;

  const { headText, bodyText, internalLinks } = page;

  if (headText) {
    const headEmbedding = await generateVectorEmbeddings({ text: headText });
    await insertIntoDB({
      embedding: headEmbedding,
      document: headText,
      url,
      type: "head",
    });
  }

  const chunks = chunkText(bodyText, 200);
  for (const chunk of chunks) {

    if (!chunk.trim()) continue;

    const emb = await generateVectorEmbeddings({ text: chunk });

    await insertIntoDB({
      embedding: emb,
      document: chunk,
      url,
      type: "body",
    });
  }

  for (const link of internalLinks) {
    const nextUrl = joinUrl(url, link);
    // if (!nextUrl) continue;
    // if (!nextUrl.startsWith(START_URL)) continue;
    await ingest(nextUrl);
  }

  // console.log(` Ingested ${url}`);
}




async function chat(question) {
  const questionEmbedding = await generateVectorEmbeddings({ text: question });

  const collection = await chroma.getOrCreateCollection({
    name: COLLECTION_NAME,
    embeddingFunction: null,
  });

  const result = await collection.query({
    nResults: 3,
    queryEmbeddings: [questionEmbedding],
  });

  console.log(result);
  

  const context = result.documents.flat().join("\n");
  
  const response = await openai.chat.completions.create({
    model: "llama-3.1-8b-instant",
    messages: [
      {
        role: "system",
        content:
          "You are an AI support agent for this website. Answer strictly from the provided context. If the answer is not present, say you don't know.",
      },
      {
        role: "user",
        content: `Context:\n${context}\n\nQuestion: ${question}`,
      },
    ],
  });

  console.log("\n🤖 ANSWER:");
  console.log(response.choices[0].message.content);
}


// await ingest("https://www.virajmultipurposehall.site");

await chat("who is rani patil");
