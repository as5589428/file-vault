import express from 'express';
import { ObjectId } from 'mongodb';
import { getPayloadsCollection, getPadsCollection } from '../db.js';
import { wrap } from '../http.js';
import { cleanTitle, countLines, getDeterministicColor, toPublicPad } from '../pads.js';

export const payloadsRouter = express.Router();

payloadsRouter.use(express.json({ limit: '20mb' }));

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function generatePortalSubPads(apiName, erp = 'USROTC', region = 'APAC') {
  const ts = Date.now();
  const nameLower = apiName.toLowerCase();

  if (nameLower.includes('stock-price') || nameLower.includes('product-price') || nameLower.includes('price')) {
    return [
      {
        id: `sub_${ts}_1`,
        name: '1. Stock & Price Inquiry Request',
        format: 'json',
        content: JSON.stringify({
          api: apiName,
          erpSystem: erp,
          region: region,
          soldTo: "{{soldTo}}",
          inquiryDate: "{{date}}",
          items: [
            { itemNumber: "2100-VALVE", requestedQty: 50, uom: "EA", branchPlant: "M10" },
            { itemNumber: "4500-GASKET", requestedQty: 100, uom: "EA", branchPlant: "M10" }
          ]
        }, null, 2),
      },
      {
        id: `sub_${ts}_2`,
        name: '2. Simulated ERP Pricing Response (200 OK)',
        format: 'json',
        content: JSON.stringify({
          status: "SUCCESS",
          soldTo: "{{soldTo}}",
          currency: "USD",
          items: [
            {
              itemNumber: "2100-VALVE",
              availableQty: 420,
              basePrice: 160.00,
              customerPrice: 145.50,
              discountPercent: 9.06,
              leadTimeDays: 2
            },
            {
              itemNumber: "4500-GASKET",
              availableQty: 1250,
              basePrice: 15.00,
              customerPrice: 12.80,
              discountPercent: 14.66,
              leadTimeDays: 1
            }
          ],
          totalEstimated: 8555.00
        }, null, 2),
      },
      {
        id: `sub_${ts}_3`,
        name: '3. Availability Matrix & Lot Status',
        format: 'json',
        content: JSON.stringify({
          lots: [
            { lotNumber: "LOT-2026-M10-09", branchPlant: "M10", status: "AVAILABLE", expiryDate: "2028-12-31" }
          ]
        }, null, 2),
      }
    ];
  }

  if (nameLower.includes('soldto') || nameLower.includes('customer')) {
    return [
      {
        id: `sub_${ts}_1`,
        name: '1. Sold-To Lookup & Header Request',
        format: 'json',
        content: JSON.stringify({
          api: apiName,
          erpSystem: erp,
          region: region,
          userContext: {
            username: "portal_buyer_apac@enterprise.com",
            regionCode: region
          }
        }, null, 2),
      },
      {
        id: `sub_${ts}_2`,
        name: '2. Sold-To Accounts List Response (200 OK)',
        format: 'json',
        content: JSON.stringify({
          status: "SUCCESS",
          accounts: [
            {
              soldToNumber: "{{soldTo}}",
              soldToName: "Regional Operations Corp",
              companyCode: "00010",
              defaultShipTo: "8839201",
              currency: "USD",
              creditLimit: 250000.00,
              status: "ACTIVE"
            }
          ]
        }, null, 2),
      }
    ];
  }

  if (nameLower.includes('order') || nameLower.includes('delivery') || nameLower.includes('invoice')) {
    return [
      {
        id: `sub_${ts}_1`,
        name: '1. Request Payload',
        format: 'json',
        content: JSON.stringify({
          api: apiName,
          erpSystem: erp,
          region: region,
          soldTo: "{{soldTo}}",
          orderReference: "{{orderId}}",
          date: "{{date}}",
          filters: { page: 1, limit: 20, status: "ALL" }
        }, null, 2),
      },
      {
        id: `sub_${ts}_2`,
        name: '2. Response Payload (200 OK)',
        format: 'json',
        content: JSON.stringify({
          status: "SUCCESS",
          api: apiName,
          totalCount: 1,
          data: [
            {
              orderNumber: "{{orderId}}",
              soldTo: "{{soldTo}}",
              orderDate: "{{date}}",
              erpDocument: "SO-884910",
              orderTotal: 12450.00,
              currency: "USD",
              fulfillmentStatus: "IN_PROCESS"
            }
          ]
        }, null, 2),
      },
      {
        id: `sub_${ts}_3`,
        name: '3. Error Response (400 Bad Request)',
        format: 'json',
        content: JSON.stringify({
          status: "ERROR",
          errorCode: "ERR_VALIDATION_FAILED",
          message: `Validation failed for ${apiName} against ${erp}`,
          timestamp: new Date().toISOString()
        }, null, 2),
      }
    ];
  }

  // Default smart template
  return [
    {
      id: `sub_${ts}_1`,
      name: '1. Request Payload',
      format: 'json',
      content: JSON.stringify({
        api: apiName,
        erpSystem: erp,
        region: region,
        soldTo: "{{soldTo}}",
        timestamp: new Date().toISOString(),
        requestParams: {}
      }, null, 2),
    },
    {
      id: `sub_${ts}_2`,
      name: '2. Success Response (200 OK)',
      format: 'json',
      content: JSON.stringify({
        status: "SUCCESS",
        api: apiName,
        message: `Handled successfully by ${erp} in region ${region}`,
        data: {}
      }, null, 2),
    },
    {
      id: `sub_${ts}_3`,
      name: '3. Error Mock (400 / 500)',
      format: 'json',
      content: JSON.stringify({
        status: "ERROR",
        errorCode: "ERR_API_EXECUTION",
        message: `Failed to execute ${apiName}`
      }, null, 2),
    }
  ];
}

// Built-in Enterprise Templates with rich sub-pads
const ENTERPRISE_TEMPLATES = [
  {
    templateId: 'jde-soldto-order',
    name: 'JDE Sold-To & Sales Order Master',
    erp: 'JDE',
    region: 'APAC',
    category: 'Order & Customer Master',
    description: 'Complete JD Edwards EnterpriseOne BSSV / Orchestrator payload suite with Sold-To Header, Ship-To, Pricing, and Line Items.',
    subPads: [
      {
        id: 'sub_jde_header',
        name: '1. Sold-To & Header Request',
        format: 'json',
        content: JSON.stringify({
          orchestration: "ORCH_SalesOrder_Create",
          environment: "JDE_APAC_PROD",
          header: {
            soldToNumber: "{{soldTo}}",
            soldToName: "APAC Regional Distributor Ltd",
            orderCompany: "00010",
            businessUnit: "M10",
            orderType: "SO",
            currencyCode: "SGD",
            regionCode: "{{region}}",
            requestedDate: "{{date}}",
            customerPO: "PO-APAC-2026-9901",
            paymentTerms: "NET30",
            headerNotes: "Automated B2B EDI dispatch"
          }
        }, null, 2)
      },
      {
        id: 'sub_jde_shipto',
        name: '2. Ship-To & Address Book Master',
        format: 'json',
        content: JSON.stringify({
          shipToNumber: "8839201",
          shipToName: "APAC Central Logistics Hub",
          addressLine1: "12 Marina Boulevard #24-01",
          city: "Singapore",
          postalCode: "018982",
          country: "SG",
          taxId: "GST-SG-1092837",
          deliveryInstructions: "Call dispatch at gate 4 prior to unloading"
        }, null, 2)
      },
      {
        id: 'sub_jde_items',
        name: '3. Line Items & Pricing Breakdown',
        format: 'json',
        content: JSON.stringify({
          orderLines: [
            {
              lineNumber: "1.000",
              itemNumber: "2100-VALVE",
              description: "High Pressure Hydraulic Valve 25mm",
              quantityOrdered: 50,
              unitOfMeasure: "EA",
              unitPrice: 145.50,
              extendedPrice: 7275.00,
              branchPlant: "M10",
              glClass: "IN30"
            },
            {
              lineNumber: "2.000",
              itemNumber: "4500-GASKET",
              description: "Industrial Flange Seal Kit",
              quantityOrdered: 200,
              unitOfMeasure: "EA",
              unitPrice: 12.80,
              extendedPrice: 2560.00,
              branchPlant: "M10",
              glClass: "IN10"
            }
          ],
          totalAmount: 9835.00,
          currency: "SGD"
        }, null, 2)
      },
      {
        id: 'sub_jde_resp_200',
        name: '4. Success Response (200 OK)',
        format: 'json',
        content: JSON.stringify({
          status: "SUCCESS",
          orderNumber: 489201,
          orderType: "SO",
          orderCompany: "00010",
          soldTo: "{{soldTo}}",
          jdeTimestamp: "2026-10-09T17:30:00.000Z",
          messages: [
            "Order 489201 created successfully in branch plant M10.",
            "Credit check passed: Limit available."
          ]
        }, null, 2)
      },
      {
        id: 'sub_jde_err_400',
        name: '5. Error Response (400 Sold-To Invalid)',
        format: 'json',
        content: JSON.stringify({
          status: "ERROR",
          errorCode: "JDE_E0401_SOLDTO_NOT_FOUND",
          errorMessage: "Address Number {{soldTo}} does not exist in F0101 Address Book Master for company 00010.",
          context: {
            field: "soldToNumber",
            rejectedValue: "{{soldTo}}",
            region: "{{region}}"
          },
          actionRequired: "Verify address book record in P01012 before re-submitting."
        }, null, 2)
      }
    ]
  },
  {
    templateId: 'sap-s4hana-idoc',
    name: 'SAP S/4HANA IDoc ORDERS05 & BAPI',
    erp: 'SAP',
    region: 'EMEA',
    category: 'Sales & Distribution (SD)',
    description: 'Standard SAP IDoc ORDERS05 structure including control record, E1EDK01 header, E1EDKA1 partner roles, and line segments.',
    subPads: [
      {
        id: 'sub_sap_idoc_xml',
        name: '1. IDoc ORDERS05 XML Envelope',
        format: 'xml',
        content: `<?xml version="1.0" encoding="UTF-8"?>
<ORDERS05>
  <IDOC BEGIN="1">
    <EDI_DC40 SEGMENT="1">
      <TABNAM>EDI_DC40</TABNAM>
      <DIRECT>2</DIRECT>
      <IDOCTYP>ORDERS05</IDOCTYP>
      <MESTYP>ORDERS</MESTYP>
      <SNDPRT>LS</SNDPRT>
      <SNDPRN>FILEVAULT_EXT</SNDPRN>
      <RCVPRT>LS</RCVPRT>
      <RCVPRN>SAP_EMEA_PRD</RCVPRN>
    </EDI_DC40>
    <E1EDK01 SEGMENT="1">
      <ACTION>000</ACTION>
      <CURCY>EUR</CURCY>
      <WKURS>1.00000</WKURS>
      <BELNR>{{orderId}}</BELNR>
    </E1EDK01>
    <E1EDKA1 SEGMENT="1">
      <PARVW>AG</PARVW>
      <PARTN>{{soldTo}}</PARTN>
      <NAME1>EMEA Industrial Parts GMBH</NAME1>
      <STRAS>Industriestrasse 42</STRAS>
      <ORT01>Frankfurt</ORT01>
      <PSTLZ>60311</PSTLZ>
      <LAND1>DE</LAND1>
    </E1EDKA1>
    <E1EDKA1 SEGMENT="1">
      <PARVW>WE</PARVW>
      <PARTN>0008849201</PARTN>
      <NAME1>EMEA Logistics Distribution Center</NAME1>
      <STRAS>Hafenstrasse 18</STRAS>
      <ORT01>Hamburg</ORT01>
      <PSTLZ>20457</PSTLZ>
      <LAND1>DE</LAND1>
    </E1EDKA1>
    <E1EDP01 SEGMENT="1">
      <POSEX>000010</POSEX>
      <MENGE>100.000</MENGE>
      <MENEE>PCE</MENEE>
      <NETWR>4500.00</NETWR>
      <E1EDP19 SEGMENT="1">
        <QUALF>002</QUALF>
        <KTEXT>Turbine Bearing Assembly</KTEXT>
      </E1EDP19>
    </E1EDP01>
  </IDOC>
</ORDERS05>`
      },
      {
        id: 'sub_sap_bapi_json',
        name: '2. BAPI_SALESORDER_CREATEFROMDAT2',
        format: 'json',
        content: JSON.stringify({
          ORDER_HEADER_IN: {
            DOC_TYPE: "TA",
            SALES_ORG: "1000",
            DISTR_CHAN: "10",
            DIVISION: "00",
            PURCH_NO_C: "PO-EMEA-8840"
          },
          ORDER_PARTNERS: [
            { PARTN_ROLE: "AG", PARTN_NUMB: "{{soldTo}}" },
            { PARTN_ROLE: "WE", PARTN_NUMB: "0008849201" }
          ],
          ORDER_ITEMS_IN: [
            {
              ITM_NUMBER: "000010",
              MATERIAL: "MAT-EMEA-001",
              TARGET_QTY: 100,
              TARGET_QU: "PC"
            }
          ]
        }, null, 2)
      },
      {
        id: 'sub_sap_bapi_resp',
        name: '3. SAP Return Messages',
        format: 'json',
        content: JSON.stringify({
          SALESDOCUMENT: "0003094812",
          RETURN: [
            {
              TYPE: "S",
              ID: "V1",
              NUMBER: "311",
              MESSAGE: "Standard Order 0003094812 has been saved."
            }
          ]
        }, null, 2)
      }
    ]
  },
  {
    templateId: 'oracle-fusion-cloud-rest',
    name: 'Oracle Fusion Cloud Sales Order REST',
    erp: 'Oracle Cloud ERP',
    region: 'NA',
    category: 'Supply Chain Management (SCM)',
    description: 'Oracle Fusion Cloud Order Management REST payload suite with header, bill-to/ship-to parties, and line items.',
    subPads: [
      {
        id: 'sub_ora_header',
        name: '1. Sales Order POST Payload',
        format: 'json',
        content: JSON.stringify({
          SourceTransactionSystem: "OPS_PORTAL",
          SourceTransactionNumber: "ORD-NA-2026-104",
          BuyingPartyNumber: "{{soldTo}}",
          BusinessUnit: "US1 Business Unit",
          LegalEntity: "US1 Legal Entity",
          CustomerPONumber: "CUST-PO-7749",
          TransactionTypeCode: "Standard Orders",
          RequestedFulfillmentDate: "{{date}}",
          PaymentTerms: "Net 30",
          billToCustomer: {
            CustomerNumber: "{{soldTo}}",
            PartyName: "North America Tech Systems Inc",
            Address1: "100 Innovation Way",
            City: "Austin",
            State: "TX",
            PostalCode: "78701",
            Country: "US"
          },
          shipToCustomer: {
            CustomerNumber: "99042",
            PartyName: "Austin Fulfillment Hub",
            Address1: "500 Logistics Blvd",
            City: "Austin",
            State: "TX",
            PostalCode: "78744",
            Country: "US"
          },
          lines: [
            {
              SourceTransactionLineNumber: "1",
              ProductNumber: "PROD-SERVER-BLADE",
              OrderedQuantity: 10,
              OrderedUOM: "Each",
              UnitSellingPrice: 3200.00
            }
          ]
        }, null, 2)
      },
      {
        id: 'sub_ora_resp',
        name: '2. Oracle REST 201 Created',
        format: 'json',
        content: JSON.stringify({
          OrderNumber: "DOO_1002938",
          StatusCode: "DRAFT",
          HeaderId: 300000049281,
          SourceTransactionNumber: "ORD-NA-2026-104",
          TotalAmount: 32000.00,
          CurrencyCode: "USD"
        }, null, 2)
      }
    ]
  },
  {
    templateId: 'netsuite-suitetalk-rest',
    name: 'NetSuite SuiteTalk REST API',
    erp: 'NetSuite',
    region: 'Global',
    category: 'ERP & Financials',
    description: 'NetSuite SuiteTalk REST Web Services salesOrder resource and customer entity lookup.',
    subPads: [
      {
        id: 'sub_ns_salesorder',
        name: '1. NetSuite SalesOrder Payload',
        format: 'json',
        content: JSON.stringify({
          entity: {
            id: "{{soldTo}}"
          },
          subsidiary: {
            id: "1"
          },
          tranDate: "{{date}}",
          memo: "Automated API Synchronization via File Vault",
          item: {
            items: [
              {
                item: { id: "104" },
                quantity: 25,
                rate: 85.00,
                amount: 2125.00
              }
            ]
          }
        }, null, 2)
      },
      {
        id: 'sub_ns_resp',
        name: '2. NetSuite Response',
        format: 'json',
        content: JSON.stringify({
          id: "59201",
          links: [
            {
              rel: "self",
              href: "https://{{accountId}}.suitetalk.api.netsuite.com/services/rest/record/v1/salesOrder/59201"
            }
          ]
        }, null, 2)
      }
    ]
  },
  {
    templateId: 'salesforce-composite-rest',
    name: 'Salesforce Enterprise Composite Graph',
    erp: 'Salesforce',
    region: 'Global',
    category: 'CRM & Integration',
    description: 'Composite API request creating Account, Contact, and Order objects in a single transactional batch.',
    subPads: [
      {
        id: 'sub_sf_composite',
        name: '1. Composite Batch Request',
        format: 'json',
        content: JSON.stringify({
          allOrNone: true,
          compositeRequest: [
            {
              method: "POST",
              url: "/services/data/v60.0/sobjects/Account",
              referenceId: "NewAccount",
              body: {
                Name: "Enterprise Client {{region}}",
                AccountNumber: "{{soldTo}}",
                BillingCity: "San Francisco",
                BillingCountry: "USA"
              }
            },
            {
              method: "POST",
              url: "/services/data/v60.0/sobjects/Contact",
              referenceId: "NewContact",
              body: {
                FirstName: "Alex",
                LastName: "Smith",
                AccountId: "@{NewAccount.id}",
                Email: "asmith@enterprise-client.com"
              }
            }
          ]
        }, null, 2)
      },
      {
        id: 'sub_sf_resp',
        name: '2. Composite Batch Response',
        format: 'json',
        content: JSON.stringify({
          compositeResponse: [
            {
              body: { id: "0018c000028ABC123", success: true, errors: [] },
              httpStatusCode: 201,
              referenceId: "NewAccount"
            },
            {
              body: { id: "0038c000039XYZ456", success: true, errors: [] },
              httpStatusCode: 201,
              referenceId: "NewContact"
            }
          ]
        }, null, 2)
      }
    ]
  },
  {
    templateId: 'usrotc-order-to-cash',
    name: 'USROTC Order-to-Cash (OTC) Suite',
    erp: 'USROTC',
    region: 'APAC',
    category: 'Order to Cash (OTC)',
    description: 'Enterprise USROTC Order-to-Cash integration pipeline with Sold-To Master Validation, Order Orchestration, Credit Check, and Invoicing sub-pads.',
    subPads: [
      {
        id: 'sub_usrotc_soldto',
        name: '1. USROTC Sold-To Master Validation',
        format: 'json',
        content: JSON.stringify({
          system: "USROTC_CORE",
          transactionType: "OTC_SOLDTO_VALIDATE",
          region: "{{region}}",
          timestamp: "{{date}}T00:00:00.000Z",
          soldToAccount: {
            soldToId: "{{soldTo}}",
            legalEntity: "USROTC_{{region}}_ENTITY",
            taxJurisdiction: "APAC_DIRECT",
            creditStatus: "APPROVED",
            creditLimit: 500000.00,
            currency: "USD",
            accountStatus: "ACTIVE"
          }
        }, null, 2)
      },
      {
        id: 'sub_usrotc_order',
        name: '2. USROTC Order Orchestration Payload',
        format: 'json',
        content: JSON.stringify({
          otcOrderHeader: {
            orderReference: "{{orderId}}",
            soldToParty: "{{soldTo}}",
            orderType: "STANDARD_OTC",
            salesOrg: "USROTC_SALES_100",
            distributionChannel: "DIRECT_EDI",
            division: "INDUSTRIAL_PARTS",
            orderDate: "{{date}}",
            paymentTerms: "NET30",
            totalOrderValue: 24500.00,
            currency: "USD"
          },
          lineItems: [
            {
              itemSeq: 1,
              sku: "OTC-TURBINE-01",
              description: "Commercial Turbine Actuator",
              orderQty: 20,
              uom: "EA",
              unitPrice: 1225.00,
              taxCode: "TAX_EXEMPT_B2B",
              warehouseLocation: "APAC_WH_01"
            }
          ]
        }, null, 2)
      },
      {
        id: 'sub_usrotc_credit',
        name: '3. USROTC Credit Check & Risk Assessment',
        format: 'json',
        content: JSON.stringify({
          creditAssessment: {
            soldToNumber: "{{soldTo}}",
            requestedAmount: 24500.00,
            currency: "USD",
            exposureCalculated: 112000.00,
            maxAllowedExposure: 500000.00,
            creditDecision: "PASS",
            riskCategory: "LOW_RISK",
            authorizedBy: "AUTO_OTC_ENGINE"
          }
        }, null, 2)
      },
      {
        id: 'sub_usrotc_fulfillment',
        name: '4. USROTC Fulfillment & Invoicing Dispatch',
        format: 'json',
        content: JSON.stringify({
          otcStatus: "DISPATCHED",
          salesOrderId: "OTC-ORD-984021",
          invoiceNumber: "INV-USROTC-2026-4409",
          soldTo: "{{soldTo}}",
          region: "{{region}}",
          trackingNumber: "TRK-APAC-99482-OTC",
          fulfillmentDate: "{{date}}",
          messages: [
            "Order passed all USROTC validation checkpoints.",
            "Invoice posted to General Ledger."
          ]
        }, null, 2)
      }
    ]
  }
];

/* ------------------------------------------------------------------- list */

payloadsRouter.get('/', wrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  const region = (req.query.region || '').toString().trim();
  const erp = (req.query.erp || '').toString().trim();
  const search = (req.query.search || '').toString().trim();

  const filter = {};
  if (region && region.toLowerCase() !== 'all') {
    filter.region = { $regex: `^${escapeRegex(region)}$`, $options: 'i' };
  }
  if (erp && erp.toLowerCase() !== 'all') {
    filter.erp = { $regex: `^${escapeRegex(erp)}$`, $options: 'i' };
  }
  if (search) {
    const rx = { $regex: escapeRegex(search), $options: 'i' };
    filter.$or = [
      { name: rx },
      { erp: rx },
      { region: rx },
      { category: rx },
      { description: rx },
      { 'subPads.name': rx },
    ];
  }

  const collection = getPayloadsCollection();
  const [docs, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ isPinned: -1, updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  res.json({
    payloads: docs.map((doc) => ({
      id: doc._id.toString(),
      name: doc.name || 'Untitled Payload',
      erp: doc.erp || 'Generic ERP',
      region: doc.region || 'Global',
      category: doc.category || 'General',
      description: doc.description || '',
      isPinned: Boolean(doc.isPinned),
      pinnedNote: doc.pinnedNote || '',
      subPadCount: Array.isArray(doc.subPads) ? doc.subPads.length : 0,
      subPadNames: Array.isArray(doc.subPads) ? doc.subPads.map((s) => s.name) : [],
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    })),
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}));

/* ------------------------------------------------------------- templates */

payloadsRouter.get('/templates', wrap(async (_req, res) => {
  res.json({ templates: ENTERPRISE_TEMPLATES });
}));

/* ----------------------------------------------------------------- create */

payloadsRouter.post('/', wrap(async (req, res) => {
  const { templateId, name, erp, region, category, description, subPads, isPinned, pinnedNote } = req.body || {};

  let payloadDoc;

  if (templateId) {
    const tpl = ENTERPRISE_TEMPLATES.find((t) => t.templateId === templateId);
    if (!tpl) return res.status(404).json({ error: 'Template not found.' });

    const now = new Date();
    payloadDoc = {
      name: name?.trim() || tpl.name,
      erp: erp?.trim() || tpl.erp,
      region: region?.trim() || tpl.region,
      category: category?.trim() || tpl.category,
      description: description?.trim() || tpl.description,
      isPinned: Boolean(isPinned),
      pinnedNote: typeof pinnedNote === 'string' ? pinnedNote.slice(0, 1000) : '',
      subPads: tpl.subPads.map((s, idx) => ({
        id: s.id || `sub_${Date.now()}_${idx}`,
        name: s.name || `Sub-Pad ${idx + 1}`,
        format: s.format || 'json',
        content: s.content || '',
      })),
      createdAt: now,
      updatedAt: now,
    };
  } else {
    const cleanName = (name || '').trim() || 'New Enterprise Payload';
    const cleanErp = (erp || '').trim() || 'JDE';
    const cleanRegion = (region || '').trim() || 'APAC';
    const cleanCategory = (category || '').trim() || 'Order Processing';
    const cleanDesc = (description || '').trim();

    let initialSubPads = [];
    if (Array.isArray(subPads) && subPads.length > 0) {
      initialSubPads = subPads.map((s, idx) => ({
        id: s.id || `sub_${Date.now()}_${idx}`,
        name: (s.name || '').trim() || `Sub-Pad ${idx + 1}`,
        format: s.format || 'json',
        content: typeof s.content === 'string' ? s.content : '{}',
      }));
    } else {
      initialSubPads = generatePortalSubPads(cleanName, cleanErp, cleanRegion);
    }

    const now = new Date();
    payloadDoc = {
      name: cleanName,
      erp: cleanErp,
      region: cleanRegion,
      category: cleanCategory,
      description: cleanDesc,
      isPinned: Boolean(isPinned),
      pinnedNote: typeof pinnedNote === 'string' ? pinnedNote.slice(0, 1000) : '',
      subPads: initialSubPads,
      createdAt: now,
      updatedAt: now,
    };
  }

  const { insertedId } = await getPayloadsCollection().insertOne(payloadDoc);
  res.status(201).json({
    ...payloadDoc,
    id: insertedId.toString(),
    _id: undefined,
  });
}));

/* -------------------------------------------------------------------- read */

payloadsRouter.get('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid payload id.' });

  const doc = await getPayloadsCollection().findOne({ _id: id });
  if (!doc) return res.status(404).json({ error: 'Payload not found.' });

  res.json({
    id: doc._id.toString(),
    name: doc.name,
    erp: doc.erp,
    region: doc.region,
    category: doc.category,
    description: doc.description || '',
    isPinned: Boolean(doc.isPinned),
    pinnedNote: doc.pinnedNote || '',
    subPads: doc.subPads || [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  });
}));

/* ------------------------------------------------------------------ update */

payloadsRouter.put('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid payload id.' });

  const { name, erp, region, category, description, isPinned, pinnedNote, subPads } = req.body || {};
  const updateFields = {
    updatedAt: new Date(),
  };

  if (name !== undefined) updateFields.name = (name || '').trim() || 'Untitled Payload';
  if (erp !== undefined) updateFields.erp = (erp || '').trim() || 'Generic ERP';
  if (region !== undefined) updateFields.region = (region || '').trim() || 'Global';
  if (category !== undefined) updateFields.category = (category || '').trim() || 'General';
  if (description !== undefined) updateFields.description = (description || '').trim();
  if (isPinned !== undefined) updateFields.isPinned = Boolean(isPinned);
  if (pinnedNote !== undefined) updateFields.pinnedNote = String(pinnedNote || '').slice(0, 1000);

  if (Array.isArray(subPads)) {
    updateFields.subPads = subPads.map((s, idx) => ({
      id: s.id || `sub_${Date.now()}_${idx}`,
      name: (s.name || '').trim() || `Sub-Pad ${idx + 1}`,
      format: s.format || 'json',
      content: typeof s.content === 'string' ? s.content : '',
    }));
  }

  const result = await getPayloadsCollection().findOneAndUpdate(
    { _id: id },
    { $set: updateFields },
    { returnDocument: 'after' }
  );

  const doc = result.value || result;
  if (!doc) return res.status(404).json({ error: 'Payload not found.' });

  res.json({
    id: doc._id.toString(),
    name: doc.name,
    erp: doc.erp,
    region: doc.region,
    category: doc.category,
    description: doc.description || '',
    isPinned: Boolean(doc.isPinned),
    pinnedNote: doc.pinnedNote || '',
    subPads: doc.subPads || [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  });
}));

/* ------------------------------------------------------------------ delete */

payloadsRouter.delete('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid payload id.' });

  const { deletedCount } = await getPayloadsCollection().deleteOne({ _id: id });
  if (!deletedCount) return res.status(404).json({ error: 'Payload not found.' });

  res.json({ deleted: true });
}));

/* ------------------------------------------------------------ send to pad */

payloadsRouter.post('/:id/send-to-pad', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid payload id.' });

  const doc = await getPayloadsCollection().findOne({ _id: id });
  if (!doc) return res.status(404).json({ error: 'Payload not found.' });

  const subPadId = req.body?.subPadId;
  let textToTransfer = '';
  let padTitle = `${doc.name} [${doc.erp} - ${doc.region}]`;

  if (subPadId && Array.isArray(doc.subPads)) {
    const sub = doc.subPads.find((s) => s.id === subPadId);
    if (sub) {
      textToTransfer = sub.content || '';
      padTitle = `${doc.name} · ${sub.name}`;
    }
  }

  if (!textToTransfer && Array.isArray(doc.subPads) && doc.subPads.length > 0) {
    textToTransfer = doc.subPads[0].content || '';
    padTitle = `${doc.name} · ${doc.subPads[0].name}`;
  }

  const title = cleanTitle(padTitle);
  const color = getDeterministicColor(title);
  const now = new Date();
  const padDoc = {
    title,
    color,
    text: textToTransfer,
    version: 1,
    lines: countLines(textToTransfer),
    chars: textToTransfer.length,
    createdAt: now,
    updatedAt: now,
  };

  const { insertedId } = await getPadsCollection().insertOne(padDoc);
  res.status(201).json({
    success: true,
    pad: toPublicPad({ ...padDoc, _id: insertedId }),
    padUrl: `/text#${insertedId.toString()}`,
  });
}));
