import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.print("Enter two numbers: ");
        int a = sc.nextInt();
        int b = sc.nextInt();
        System.out.println();
        System.out.println(a + " + " + b + " = " + (a + b));
        if (a > b) {
            System.out.println("The larger is " + a);
        } else {
            System.out.println("The larger is " + b);
        }
    }
}
