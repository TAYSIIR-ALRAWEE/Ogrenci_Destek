import asyncio
import httpx

async def send_test():
    # رابط الاختبار مال n8n مالتك
    url = "http://127.0.0.1:5678/webhook-test/79e1b2ec-b36d-4181-9217-2a3837a7dfce"
    
    # رسالة وهمية للتجربة
    payload = {
        "student_chat_id": 99887766,
        "text": "مرحباً، هاي رسالة تجريبية من السكريبت المباشر!",
        "available_departments": "IT"
    }
    
    print("🚀 جاري إرسال الطلب إلى n8n...")
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(url, json=payload)
            
        print(f"✅ تمت العملية! حالة الرد: {response.status_code}")
        if response.status_code == 200:
            print("🎉 مبروك! n8n استلم الرسالة بنجاح.")
        else:
            print(f"⚠️ n8n جاوب بس اكو مشكلة: {response.text}")
            
    except Exception as e:
        print(f"❌ صار خطأ بالاتصال والشبكة: {e}")

# تشغيل الكود
if __name__ == "__main__":
    asyncio.run(send_test())
